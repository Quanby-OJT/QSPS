#!/usr/bin/env bash
# ==========================================================
# QSPS backup run (RON-243, TOR R166)
# ==========================================================
# One run = one encrypted archive at BACKUP_DEST holding:
#   db/database.dump     pg_dump custom format (every table, schema + data)
#   db/roles.sql         role definitions without passwords (best effort)
#   db/toc.txt           pg_restore --list of the dump (proves it is readable)
#   files/               uploads, announcement media, OPS-4 archive files
#   setup/repo/          compose files, nginx config, env TEMPLATES, migrations
#   setup/host/          allow-listed setup files from the live host (optional)
#   manifest.json        what, when, where from
#   MANIFEST.sha256      sha256 of every file above
# then prunes old archives (retention) and records the result.
#
# Exit 0 = archive written and uploaded and retention applied.
# Exit 1 = failure: a JSON "backup.failed" line on stderr, the status file
# says failed, and BACKUP_ALERT_WEBHOOK_URL (if set) is called.
#
# Settings are environment variables; the full list is in
# docs/ops/backups.md.
# ==========================================================
set -Eeuo pipefail

HERE=$(cd "$(dirname "$0")" && pwd)
# shellcheck source=ops/backup/lib.sh
. "$HERE/lib.sh"

DATABASE_URL_FOR_BACKUP=${BACKUP_DATABASE_URL:-${DATABASE_URL:-}}
BACKUP_DEST=${BACKUP_DEST:-}
BACKUP_FILES_SOURCE=${BACKUP_FILES_SOURCE:-}
BACKUP_ENCRYPTION=${BACKUP_ENCRYPTION:-age}
BACKUP_RECIPIENTS_FILE=${BACKUP_RECIPIENTS_FILE:-/run/qsps-backup/recipients}
BACKUP_KEEP_DAILY=${BACKUP_KEEP_DAILY:-30}
BACKUP_KEEP_MONTHLY=${BACKUP_KEEP_MONTHLY:-12}
BACKUP_WORK_DIR=${BACKUP_WORK_DIR:-/var/lib/qsps-backup/work}
BACKUP_SETUP_DIR=${BACKUP_SETUP_DIR:-$HERE/setup}
BACKUP_HOST_SETUP_DIR=${BACKUP_HOST_SETUP_DIR:-}
BACKUP_ENVIRONMENT=${BACKUP_ENVIRONMENT:-production}

STEP=config
ARCHIVE_NAME=""
RUN_DIR=""

on_exit() {
	local rc=$?
	# The staging directory holds the plaintext dump: always remove it.
	if [ -n "$RUN_DIR" ] && [ -d "$RUN_DIR" ]; then
		rm -r "$RUN_DIR" 2>/dev/null || true
	fi
	if [ $rc -ne 0 ]; then
		local msg="Backup failed at step '$STEP' (exit $rc). See the preceding log lines."
		log error backup.failed "$msg" step="$STEP" exit_code="$rc" environment="$BACKUP_ENVIRONMENT"
		write_status failed "$STEP" "$msg" "$ARCHIVE_NAME" || true
		notify_failure "$STEP" "$msg"
	fi
	exit $rc
}
trap on_exit EXIT

# ---------------- config checks ----------------
[ -n "$DATABASE_URL_FOR_BACKUP" ] || die "Set BACKUP_DATABASE_URL (or DATABASE_URL)" backup.config_invalid
[ -n "$BACKUP_DEST" ] || die "Set BACKUP_DEST to an off-host rclone remote (e.g. s3backup:qsps-backups/production) or a directory" backup.config_invalid
[ -n "$BACKUP_FILES_SOURCE" ] || die "Set BACKUP_FILES_SOURCE to the uploads location (rclone remote, directory, or 'none')" backup.config_invalid
case $BACKUP_ENCRYPTION in age | gpg) ;; *) die "BACKUP_ENCRYPTION must be age or gpg" backup.config_invalid ;; esac
assert_public_key_file "$BACKUP_RECIPIENTS_FILE"
for tool in pg_dump pg_restore tar gzip sha256sum "$BACKUP_ENCRYPTION"; do
	command -v "$tool" >/dev/null || die "Missing tool: $tool" backup.config_invalid
done
if is_remote "$BACKUP_DEST" || is_remote "$BACKUP_FILES_SOURCE"; then
	command -v rclone >/dev/null || die "Missing tool: rclone (needed for remote paths)" backup.config_invalid
fi

STAMP=$(date -u +%Y%m%dT%H%M%SZ)
ARCHIVE_NAME="${BACKUP_NAME_PREFIX}${STAMP}.tar.gz.${BACKUP_ENCRYPTION}"
mkdir -p "$BACKUP_WORK_DIR"
chmod 700 "$BACKUP_WORK_DIR" 2>/dev/null || true
RUN_DIR=$(mktemp -d "$BACKUP_WORK_DIR/run.XXXXXX")
CONTENT="$RUN_DIR/content"
mkdir -p "$CONTENT/db" "$CONTENT/files" "$CONTENT/setup"
started=$(date -u +%s)
log info backup.started "Backup run started" archive="$ARCHIVE_NAME" environment="$BACKUP_ENVIRONMENT"

# ---------------- database ----------------
STEP=database
pg_dump --format=custom --compress=6 --no-password \
	--dbname="$DATABASE_URL_FOR_BACKUP" --file="$CONTENT/db/database.dump"
pg_restore --list "$CONTENT/db/database.dump" >"$CONTENT/db/toc.txt"
table_count=$(grep -c ' TABLE DATA ' "$CONTENT/db/toc.txt" || true)
[ "$table_count" -gt 0 ] || die "The dump has no table data; refusing to keep an empty backup" backup.failed_validation
server_version=$(psql --no-password -Atc 'show server_version' "$DATABASE_URL_FOR_BACKUP" 2>/dev/null || echo unknown)
# Roles are cluster-wide, so pg_dump leaves them out. qsps_archiver (OPS-4)
# is one of them. Managed databases (RDS) may refuse parts of this; the
# restore runbook covers creating the role by hand, so this is best effort.
if ! pg_dumpall --roles-only --no-role-passwords --no-password \
	--dbname="$DATABASE_URL_FOR_BACKUP" --file="$CONTENT/db/roles.sql" 2>"$RUN_DIR/roles.err"; then
	log warn backup.roles_skipped "Could not dump roles; restore creates them by hand (see runbook)" \
		detail="$(head -c 300 "$RUN_DIR/roles.err")"
	rm -f "$CONTENT/db/roles.sql"
fi
log info backup.database_dumped "Database dumped" tables="$table_count" \
	bytes="$(wc -c <"$CONTENT/db/database.dump" | tr -d ' ')" server_version="$server_version"

# ---------------- uploaded files ----------------
STEP=files
if [ "$BACKUP_FILES_SOURCE" = none ]; then
	log warn backup.files_skipped "BACKUP_FILES_SOURCE=none: uploaded files are NOT in this backup"
elif is_remote "$BACKUP_FILES_SOURCE"; then
	rclone copy --checksum "$BACKUP_FILES_SOURCE" "$CONTENT/files"
else
	[ -d "$BACKUP_FILES_SOURCE" ] || die "BACKUP_FILES_SOURCE $BACKUP_FILES_SOURCE is not a directory" backup.config_invalid
	cp -R "$BACKUP_FILES_SOURCE/." "$CONTENT/files/"
fi
file_count=$(find "$CONTENT/files" -type f | wc -l | tr -d ' ')
log info backup.files_copied "Uploaded files copied" files="$file_count" source="$BACKUP_FILES_SOURCE"
# Zero files is legal on a fresh install, but it is also what a wrong source
# looks like (local volume while uploads go to S3). Say so on every run.
if [ "$file_count" -eq 0 ] && [ "$BACKUP_FILES_SOURCE" != none ]; then
	log warn backup.files_empty "No uploaded files found at BACKUP_FILES_SOURCE; check it matches the backend's STORAGE_DRIVER" \
		source="$BACKUP_FILES_SOURCE"
fi

# ---------------- setup files ----------------
STEP=setup
if [ -d "$BACKUP_SETUP_DIR" ]; then
	mkdir -p "$CONTENT/setup/repo"
	cp -R "$BACKUP_SETUP_DIR/." "$CONTENT/setup/repo/"
else
	log warn backup.setup_missing "No baked setup files at $BACKUP_SETUP_DIR"
fi
# Live host files, allow-listed by name so a secret can never come along:
# no .env, no keys, no certificates. Only templates and configs.
if [ -n "$BACKUP_HOST_SETUP_DIR" ] && [ -d "$BACKUP_HOST_SETUP_DIR" ]; then
	mkdir -p "$CONTENT/setup/host"
	(
		cd "$BACKUP_HOST_SETUP_DIR"
		# *.conf only under an nginx directory: other *.conf files (rclone.conf,
		# for one) can hold credentials. .env.example matches *.example; a real
		# .env or .env.production matches nothing here.
		find . -type f \( -name 'docker-compose*.yml' -o -name 'docker-compose*.yaml' \
			-o -name 'compose*.yml' -o \( -path '*nginx*' -name '*.conf' \) -o -name '*.example' \
			-o -name '*.service' -o -name '*.timer' \) \
			! -path '*/certs/*' ! -path '*/.git/*' -print
	) | while IFS= read -r rel; do
		mkdir -p "$CONTENT/setup/host/$(dirname "$rel")"
		cp "$BACKUP_HOST_SETUP_DIR/$rel" "$CONTENT/setup/host/$rel"
	done
fi
# Defence in depth: nothing that looks like a secret leaves in setup/.
if find "$CONTENT/setup" -type f \( -name '.env' -o -name '.env.local' -o -name '.env.production' \
	-o -name '*.pem' -o -name '*.key' -o -name '*.p12' \) | grep -q .; then
	die "A secret-looking file got into setup/; refusing to continue" backup.config_invalid
fi
setup_count=$(find "$CONTENT/setup" -type f | wc -l | tr -d ' ')

# ---------------- manifest ----------------
STEP=manifest
cat >"$CONTENT/manifest.json" <<EOF
{
  "format": "qsps-backup/1",
  "created_at": "$(date -u +%Y-%m-%dT%H:%M:%SZ)",
  "archive": "$ARCHIVE_NAME",
  "environment": "$(json_escape "$BACKUP_ENVIRONMENT")",
  "host": "$(json_escape "${BACKUP_HOST_LABEL:-$(hostname 2>/dev/null || echo unknown)}")",
  "image_tag": "$(json_escape "${IMAGE_TAG:-unknown}")",
  "postgres_server_version": "$(json_escape "$server_version")",
  "pg_dump_version": "$(json_escape "$(pg_dump --version)")",
  "database_tables_with_data": $table_count,
  "roles_included": $([ -f "$CONTENT/db/roles.sql" ] && echo true || echo false),
  "files_source": "$(json_escape "$BACKUP_FILES_SOURCE")",
  "files_count": $file_count,
  "setup_files_count": $setup_count,
  "encryption": "$BACKUP_ENCRYPTION"
}
EOF
(cd "$CONTENT" && find . -type f ! -name MANIFEST.sha256 -print0 | LC_ALL=C sort -z |
	xargs -0 sha256sum >MANIFEST.sha256)

# ---------------- archive + encrypt ----------------
STEP=encrypt
mkdir -p "$RUN_DIR/out"
tar -C "$CONTENT" -cf - . | gzip -6 | encrypt_stream "$BACKUP_ENCRYPTION" "$BACKUP_RECIPIENTS_FILE" \
	>"$RUN_DIR/out/$ARCHIVE_NAME"
[ -s "$RUN_DIR/out/$ARCHIVE_NAME" ] || die "Encrypted archive is empty" backup.failed_validation
(cd "$RUN_DIR/out" && sha256sum "$ARCHIVE_NAME" >"$ARCHIVE_NAME.sha256")
archive_bytes=$(wc -c <"$RUN_DIR/out/$ARCHIVE_NAME" | tr -d ' ')

# ---------------- upload ----------------
STEP=upload
# The archive first, the checksum sidecar second: a sidecar only exists for
# an archive that finished uploading.
dest_put "$RUN_DIR/out/$ARCHIVE_NAME" "$BACKUP_DEST"
dest_put "$RUN_DIR/out/$ARCHIVE_NAME.sha256" "$BACKUP_DEST"
log info backup.uploaded "Encrypted archive stored" archive="$ARCHIVE_NAME" bytes="$archive_bytes" dest="$BACKUP_DEST"

# ---------------- retention ----------------
STEP=retention
pruned=0
while IFS= read -r old; do
	[ -n "$old" ] || continue
	[ "$old" != "$ARCHIVE_NAME" ] || continue
	dest_delete "$BACKUP_DEST" "$old"
	dest_delete "$BACKUP_DEST" "$old.sha256" || true
	pruned=$((pruned + 1))
	log info backup.pruned "Old archive deleted by retention" archive="$old"
done < <(dest_list "$BACKUP_DEST" | retention_select "$BACKUP_KEEP_DAILY" "$BACKUP_KEEP_MONTHLY")

# ---------------- done ----------------
STEP=done
elapsed=$(($(date -u +%s) - started))
write_status ok done "Backup stored" "$ARCHIVE_NAME"
log info backup.succeeded "Backup finished" archive="$ARCHIVE_NAME" bytes="$archive_bytes" \
	tables="$table_count" files="$file_count" setup_files="$setup_count" pruned="$pruned" seconds="$elapsed"
notify_success
