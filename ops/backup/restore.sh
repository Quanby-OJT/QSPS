#!/usr/bin/env bash
# ==========================================================
# QSPS restore (RON-243, TOR R166 / R177)
# ==========================================================
# Decrypts one backup archive, checks every file against its manifest, and
# (when asked) loads the database and the uploaded files into a target.
# Run it on the machine that holds the PRIVATE key, never on the backup host.
#
#   restore.sh --archive <file | archive name> [options]
#
#   --from <dest>          where to fetch the archive by name (rclone remote
#                          or directory). Default: $BACKUP_DEST.
#   --identity <file>      private key: age identity file, or an armored GPG
#                          secret key. For .gpg without it, your own GnuPG
#                          keyring is used.
#   --out <dir>            where to extract (default: ./qsps-restore-<stamp>).
#                          Holds PLAINTEXT data: delete it when you are done.
#   --database-url <url>   restore the database into this EMPTY database.
#   --files-target <path>  copy files/ here (directory or rclone remote,
#                          e.g. the new S3 bucket).
#   --allow-non-empty      restore into a database that already has tables.
#   --keep-owners          keep owners and grants from the dump (needs the
#                          same roles on the target). Default drops them.
#   --verify               run verify-restore.sh afterwards.
#
# Exit 0 = everything asked for was done and checked.
# ==========================================================
set -Eeuo pipefail

HERE=$(cd "$(dirname "$0")" && pwd)
# shellcheck source=ops/backup/lib.sh
. "$HERE/lib.sh"

usage() { sed -n '2,27p' "$0" | sed 's/^# \{0,1\}//'; exit "${1:-0}"; }

ARCHIVE="" FROM=${BACKUP_DEST:-} IDENTITY="" OUT="" DB_URL="" FILES_TARGET=""
ALLOW_NON_EMPTY=0 KEEP_OWNERS=0 VERIFY=0
while [ $# -gt 0 ]; do
	case $1 in
	--archive) ARCHIVE=$2; shift 2 ;;
	--from) FROM=$2; shift 2 ;;
	--identity) IDENTITY=$2; shift 2 ;;
	--out) OUT=$2; shift 2 ;;
	--database-url) DB_URL=$2; shift 2 ;;
	--files-target) FILES_TARGET=$2; shift 2 ;;
	--allow-non-empty) ALLOW_NON_EMPTY=1; shift ;;
	--keep-owners) KEEP_OWNERS=1; shift ;;
	--verify) VERIFY=1; shift ;;
	-h | --help) usage 0 ;;
	*) echo "Unknown option: $1" >&2; usage 2 ;;
	esac
done
[ -n "$ARCHIVE" ] || usage 2

OUT=${OUT:-$PWD/qsps-restore-$(date -u +%Y%m%dT%H%M%SZ)}
mkdir -p "$OUT"
chmod 700 "$OUT" 2>/dev/null || true
FETCH="$OUT/.fetch"
mkdir -p "$FETCH"

# ---------------- fetch ----------------
if [ -f "$ARCHIVE" ]; then
	SRC=$ARCHIVE
	[ -f "$ARCHIVE.sha256" ] && cp "$ARCHIVE.sha256" "$FETCH/"
else
	[ -n "$FROM" ] || die "--archive is not a file; give --from <dest> to fetch it by name" restore.config_invalid
	log info restore.fetching "Fetching archive" archive="$ARCHIVE" from="$FROM"
	dest_get "$FROM" "$ARCHIVE" "$FETCH"
	dest_get "$FROM" "$ARCHIVE.sha256" "$FETCH" 2>/dev/null ||
		log warn restore.no_sidecar "No .sha256 sidecar next to the archive"
	SRC="$FETCH/$ARCHIVE"
fi
NAME=$(basename "$SRC")
if [ -f "$FETCH/$NAME.sha256" ] || [ -f "$SRC.sha256" ]; then
	sidecar=$([ -f "$FETCH/$NAME.sha256" ] && echo "$FETCH/$NAME.sha256" || echo "$SRC.sha256")
	want=$(cut -d' ' -f1 <"$sidecar")
	got=$(sha256sum "$SRC" | cut -d' ' -f1)
	[ "$want" = "$got" ] || die "Archive checksum does not match its .sha256 sidecar: the file is damaged or was changed" restore.checksum_mismatch
	log info restore.archive_checksum_ok "Archive matches its sidecar checksum"
fi

# ---------------- decrypt + extract ----------------
CONTENT="$OUT/content"
mkdir -p "$CONTENT"
decrypt_file "$SRC" "$IDENTITY" | gzip -dc | tar -C "$CONTENT" -xf -
log info restore.extracted "Archive decrypted and extracted" dir="$CONTENT"
(cd "$CONTENT" && sha256sum --quiet -c MANIFEST.sha256) ||
	die "Extracted files do not match MANIFEST.sha256" restore.checksum_mismatch
log info restore.manifest_ok "Every file matches MANIFEST.sha256" \
	files="$(wc -l <"$CONTENT/MANIFEST.sha256" | tr -d ' ')"

# ---------------- database ----------------
if [ -n "$DB_URL" ]; then
	existing=$(psql --no-password -Atc \
		"select count(*) from information_schema.tables where table_schema not in ('pg_catalog','information_schema')" \
		"$DB_URL")
	if [ "$existing" != 0 ] && [ $ALLOW_NON_EMPTY -eq 0 ]; then
		die "Target database already has $existing tables. Restore into an empty database, or pass --allow-non-empty." restore.target_not_empty
	fi
	flags=(--exit-on-error --no-password --dbname="$DB_URL")
	[ $KEEP_OWNERS -eq 1 ] || flags+=(--no-owner --no-acl)
	log info restore.database_started "Restoring the database"
	pg_restore "${flags[@]}" "$CONTENT/db/database.dump"
	if [ $KEEP_OWNERS -eq 0 ]; then
		psql --no-password -v ON_ERROR_STOP=1 -q -f "$HERE/post-restore.sql" "$DB_URL"
	fi
	log info restore.database_done "Database restored"
fi

# ---------------- files ----------------
if [ -n "$FILES_TARGET" ]; then
	if is_remote "$FILES_TARGET"; then
		rclone copy --checksum "$CONTENT/files" "$FILES_TARGET"
	else
		mkdir -p "$FILES_TARGET"
		cp -R "$CONTENT/files/." "$FILES_TARGET/"
	fi
	log info restore.files_done "Uploaded files restored" target="$FILES_TARGET" \
		files="$(find "$CONTENT/files" -type f | wc -l | tr -d ' ')"
fi

rm -r "$FETCH"
if [ $VERIFY -eq 1 ]; then
	[ -n "$DB_URL" ] || die "--verify needs --database-url" restore.config_invalid
	verify_args=(--content "$CONTENT" --database-url "$DB_URL")
	[ -z "$FILES_TARGET" ] || is_remote "$FILES_TARGET" || verify_args+=(--files-dir "$FILES_TARGET")
	"$HERE/verify-restore.sh" "${verify_args[@]}"
fi
log info restore.done "Restore finished. $OUT holds PLAINTEXT data: delete it when done." out="$OUT"
