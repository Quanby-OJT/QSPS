#!/usr/bin/env bash
# ==========================================================
# End-to-end test: backup -> encrypted archive -> restore -> verify,
# plus retention pruning and the failure alert path.
# ==========================================================
#   QSPS_BACKUP_TEST_DB_URL=postgres://...       source database (read only)
#   QSPS_BACKUP_TEST_RESTORE_URL=postgres://...  an EMPTY scratch database
#   bash ops/backup/test/roundtrip.test.sh
#
# Needs pg_dump/pg_restore/psql, gpg, tar, gzip, sha256sum on PATH. Uses a
# throw-away GPG key made in a temp dir and deleted afterwards (age is not
# needed; the gpg path exercises the same flow). Skips when the URLs are unset.
# The restore database is written to: never point it at real data.
# ==========================================================
set -Euo pipefail

HERE=$(cd "$(dirname "$0")" && pwd)
OPS=$(cd "$HERE/.." && pwd)
REPO=$(cd "$OPS/../.." && pwd)

if [ -z "${QSPS_BACKUP_TEST_DB_URL:-}" ] || [ -z "${QSPS_BACKUP_TEST_RESTORE_URL:-}" ]; then
	echo "roundtrip.test.sh: SKIPPED (set QSPS_BACKUP_TEST_DB_URL and QSPS_BACKUP_TEST_RESTORE_URL)"
	exit 0
fi

pass=0
failed=0
ok() { pass=$((pass + 1)); echo "ok   - $1"; }
bad() { failed=$((failed + 1)); echo "FAIL - $1"; }

tmp=$(mktemp -d)
trap 'rm -r "$tmp"' EXIT
mkdir -p "$tmp/gnupg" "$tmp/uploads/questionnaires" "$tmp/uploads/announcements" "$tmp/dest" "$tmp/fakebin"
chmod 700 "$tmp/gnupg"

# Throw-away key pair: the public half goes to "the host", the secret half
# stays with "the operator". Never committed, deleted with $tmp.
export GNUPGHOME="$tmp/gnupg"
gpg --batch --quiet --passphrase '' --quick-gen-key 'QSPS backup test <backup-test@example.invalid>' default default never 2>/dev/null
gpg --batch --quiet --armor --export >"$tmp/recipients.asc"
gpg --batch --quiet --armor --export-secret-keys >"$tmp/operator-secret.asc" 2>/dev/null
unset GNUPGHOME

# Fake uploads, including a binary-ish file and a name with a space.
printf 'questionnaire %s\n' 1 2 3 >"$tmp/uploads/questionnaires/q 1.txt"
head -c 4096 /dev/urandom >"$tmp/uploads/announcements/banner.bin"

# Old archives already at the destination, to be pruned (KEEP 2 daily + 1 monthly).
for d in 20250101 20250201 20250301 20250302; do
	: >"$tmp/dest/qsps-backup-${d}T180000Z.tar.gz.gpg"
	: >"$tmp/dest/qsps-backup-${d}T180000Z.tar.gz.gpg.sha256"
done
: >"$tmp/dest/unrelated.txt"

bash "$OPS/stage-setup.sh" "$REPO" "$tmp/setup" 2>/dev/null

common_env=(
	BACKUP_ENCRYPTION=gpg
	BACKUP_RECIPIENTS_FILE="$tmp/recipients.asc"
	BACKUP_FILES_SOURCE="$tmp/uploads"
	BACKUP_SETUP_DIR="$tmp/setup"
	BACKUP_HOST_SETUP_DIR="$REPO/nginx"
	BACKUP_WORK_DIR="$tmp/work"
	BACKUP_STATE_DIR="$tmp/state"
	BACKUP_KEEP_DAILY=2
	BACKUP_KEEP_MONTHLY=1
	BACKUP_ENVIRONMENT=test
)

# ---------- 1. backup ----------
if env "${common_env[@]}" BACKUP_DATABASE_URL="$QSPS_BACKUP_TEST_DB_URL" BACKUP_DEST="$tmp/dest" \
	bash "$OPS/backup.sh" 2>"$tmp/backup.log"; then
	ok "backup.sh exits 0"
else
	bad "backup.sh failed"; cat "$tmp/backup.log"
fi
archive=$(cd "$tmp/dest" && ls qsps-backup-2*.tar.gz.gpg | sort | tail -1)
[ -s "$tmp/dest/$archive" ] && [ -s "$tmp/dest/$archive.sha256" ] && ok "archive + sidecar uploaded ($archive)" || bad "archive missing"
grep -q '"event":"backup.succeeded"' "$tmp/backup.log" && ok "structured success line logged" || bad "no backup.succeeded line"
grep -q '"status":"ok"' "$tmp/state/last-status.json" && ok "status file says ok" || bad "status file not ok"
gzip -t <"$tmp/dest/$archive" 2>/dev/null && bad "archive is plain gzip (not encrypted)" || ok "archive is not readable as plain gzip"
grep -q -a 'COPY public' "$tmp/dest/$archive" && bad "plaintext SQL visible in archive" || ok "no plaintext SQL in archive"

# ---------- 2. retention ----------
left=$(cd "$tmp/dest" && LC_ALL=C ls | tr '\n' ' ')
want="qsps-backup-20250302T180000Z.tar.gz.gpg qsps-backup-20250302T180000Z.tar.gz.gpg.sha256 $archive $archive.sha256 unrelated.txt "
# 2 daily = new archive + 20250302; 1 monthly = the newest month (already kept).
[ "$left" = "$want" ] && ok "retention pruned old archives and sidecars, kept foreign file" || bad "retention left: $left"

# ---------- 3. restore + verify on a clean database ----------
export GNUPGHOME="$tmp/no-keyring" # prove the restore uses only the identity file
mkdir -p "$GNUPGHOME"; chmod 700 "$GNUPGHOME"
if bash "$OPS/restore.sh" --archive "$archive" --from "$tmp/dest" --identity "$tmp/operator-secret.asc" \
	--out "$tmp/restore" --database-url "$QSPS_BACKUP_TEST_RESTORE_URL" --files-target "$tmp/restored-files" \
	--verify 2>"$tmp/restore.log"; then
	ok "restore.sh --verify exits 0"
else
	bad "restore failed"; cat "$tmp/restore.log"
fi
unset GNUPGHOME
grep -q '"event":"verify.passed"' "$tmp/restore.log" && ok "verify-restore passed (row counts, migrations, files)" || bad "verify.passed not logged"
grep -o '"event":"verify.tables_checked"[^}]*' "$tmp/restore.log" || true
for f in db/database.dump db/toc.txt manifest.json MANIFEST.sha256 setup/repo/docker-compose.production.yml \
	setup/repo/.env.example setup/repo/packages/db/src/migrations setup/host/nginx.conf "files/questionnaires/q 1.txt"; do
	[ -e "$tmp/restore/content/$f" ] && ok "archive holds $f" || bad "archive lacks $f"
done
find "$tmp/restore/content/setup" -name '.env' | grep -q . && bad "a real .env got into setup/" || ok "no .env in setup/"
cmp -s "$tmp/uploads/announcements/banner.bin" "$tmp/restored-files/announcements/banner.bin" && ok "binary upload restored byte for byte" || bad "binary upload differs"

# ---------- 4. restore refuses a non-empty target ----------
if bash "$OPS/restore.sh" --archive "$archive" --from "$tmp/dest" --identity "$tmp/operator-secret.asc" \
	--out "$tmp/restore2" --database-url "$QSPS_BACKUP_TEST_RESTORE_URL" 2>"$tmp/restore2.log"; then
	bad "restore into a non-empty database was allowed"
else
	grep -q restore.target_not_empty "$tmp/restore2.log" && ok "restore refuses a non-empty database" || bad "wrong refusal: $(tail -1 "$tmp/restore2.log")"
fi

# ---------- 5. tampered archive is refused ----------
cp "$tmp/dest/$archive" "$tmp/tampered.tar.gz.gpg"
cp "$tmp/dest/$archive.sha256" "$tmp/tampered.tar.gz.gpg.sha256.orig"
printf 'X' | dd of="$tmp/tampered.tar.gz.gpg" bs=1 seek=200 conv=notrunc 2>/dev/null
sed "s/$archive/tampered.tar.gz.gpg/" "$tmp/tampered.tar.gz.gpg.sha256.orig" >"$tmp/tampered.tar.gz.gpg.sha256"
if bash "$OPS/restore.sh" --archive "$tmp/tampered.tar.gz.gpg" --identity "$tmp/operator-secret.asc" --out "$tmp/restore3" 2>"$tmp/restore3.log"; then
	bad "tampered archive was accepted"
else
	grep -q restore.checksum_mismatch "$tmp/restore3.log" && ok "tampered archive refused by checksum" || bad "tamper not caught by checksum"
fi

# ---------- 6. failure path: alert + status + exit code ----------
# A fake curl records what the webhook would receive.
cat >"$tmp/fakebin/curl" <<EOF
#!/usr/bin/env bash
printf '%s\n' "\$@" >>"$tmp/webhook.calls"
EOF
chmod +x "$tmp/fakebin/curl"
if env "${common_env[@]}" PATH="$tmp/fakebin:$PATH" BACKUP_ALERT_WEBHOOK_URL=https://alerts.example.invalid/hook \
	BACKUP_DATABASE_URL="postgres://nobody@127.0.0.1:1/none" BACKUP_DEST="$tmp/dest" \
	bash "$OPS/backup.sh" 2>"$tmp/fail.log"; then
	bad "backup with an unreachable database exited 0"
else
	ok "backup with an unreachable database exits non-zero"
fi
grep -q '"level":"error","service":"qsps-backup","event":"backup.failed".*"step":"database"' "$tmp/fail.log" && ok "backup.failed logged with step=database" || bad "no structured failure line: $(tail -2 "$tmp/fail.log")"
grep -q '"status":"failed"' "$tmp/state/last-status.json" && ok "status file says failed" || bad "status not failed"
grep -q 'QSPS backup FAILED' "$tmp/webhook.calls" 2>/dev/null && ok "failure webhook called" || bad "webhook not called"
[ -z "$(ls -A "$tmp/work" 2>/dev/null)" ] && ok "no plaintext staging left behind after failure" || bad "staging dir not cleaned: $(ls "$tmp/work")"
BACKUP_STATE_DIR="$tmp/state" bash "$OPS/entrypoint.sh" healthcheck >/dev/null && bad "healthcheck healthy after failure" || ok "healthcheck unhealthy after failure"

# ---------- 7. a private key as recipients is refused ----------
if env "${common_env[@]}" BACKUP_RECIPIENTS_FILE="$tmp/operator-secret.asc" BACKUP_DATABASE_URL="$QSPS_BACKUP_TEST_DB_URL" \
	BACKUP_DEST="$tmp/dest" bash "$OPS/backup.sh" 2>"$tmp/priv.log"; then
	bad "backup ran with a private key on the host"
else
	grep -q 'PRIVATE key' "$tmp/priv.log" && ok "private key on the host is refused" || bad "wrong refusal for private key"
fi

echo "roundtrip.test.sh: $pass passed, $failed failed"
[ $failed -eq 0 ]
