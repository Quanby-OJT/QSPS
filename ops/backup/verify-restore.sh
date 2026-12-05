#!/usr/bin/env bash
# ==========================================================
# QSPS restore verification (RON-243, TOR R166 / R177)
# ==========================================================
# Proves a restore is complete, not just that pg_restore exited 0:
#   1. every file still matches MANIFEST.sha256;
#   2. every table in the dump exists in the restored database with exactly
#      the number of rows the dump holds (counted from the dump itself, so
#      the check does not depend on when the source was read);
#   3. the drizzle migration history came across;
#   4. restored uploads (--files-dir) match the archive's files/ byte for byte;
#   5. optionally, the app answers its health check on the restored data.
#
#   verify-restore.sh --content <extracted dir> --database-url <url>
#                     [--files-dir <dir>] [--app-url <base url>]
#
# --app-url is the backend base, e.g. http://127.0.0.1:3000; the script
# calls <base>/api/v1/health.
# Exit 0 = all checks passed. Exit 1 = at least one failed (each logged).
# ==========================================================
set -Eeuo pipefail

HERE=$(cd "$(dirname "$0")" && pwd)
# shellcheck source=ops/backup/lib.sh
. "$HERE/lib.sh"

CONTENT="" DB_URL="" FILES_DIR="" APP_URL=""
while [ $# -gt 0 ]; do
	case $1 in
	--content) CONTENT=$2; shift 2 ;;
	--database-url) DB_URL=$2; shift 2 ;;
	--files-dir) FILES_DIR=$2; shift 2 ;;
	--app-url) APP_URL=$2; shift 2 ;;
	*) echo "Unknown option: $1" >&2; exit 2 ;;
	esac
done
[ -n "$CONTENT" ] && [ -n "$DB_URL" ] || { echo "usage: verify-restore.sh --content <dir> --database-url <url> [--files-dir <dir>] [--app-url <url>]" >&2; exit 2; }

failures=0
fail() { log error verify.check_failed "$1" "${@:2}"; failures=$((failures + 1)); }

# 1. manifest
if (cd "$CONTENT" && sha256sum --quiet -c MANIFEST.sha256); then
	log info verify.manifest_ok "Archive content matches MANIFEST.sha256"
else
	fail "Archive content does not match MANIFEST.sha256"
fi

# 2. row counts, table by table. COPY text format writes one row per line
# (embedded newlines are escaped), so counting lines between "COPY ..." and
# "\." gives the exact row count of the dump.
counts=$(pg_restore --data-only --file=- "$CONTENT/db/database.dump" | awk '
	/^COPY / { table = $2; n = 0; inside = 1; next }
	inside && $0 == "\\." { print table "\t" n; inside = 0; next }
	inside { n++ }
')
tables=0
rows_total=0
while IFS=$'\t' read -r table expected; do
	[ -n "$table" ] || continue
	tables=$((tables + 1))
	actual=$(psql --no-password -Atc "select count(*) from $table" "$DB_URL" 2>/dev/null) || {
		fail "Table missing after restore" table="$table"
		continue
	}
	if [ "$actual" != "$expected" ]; then
		fail "Row count differs" table="$table" expected="$expected" actual="$actual"
	fi
	rows_total=$((rows_total + expected))
done <<<"$counts"
[ "$tables" -gt 0 ] || fail "The dump holds no table data"
log info verify.tables_checked "Row counts compared" tables="$tables" rows="$rows_total"

# 3. migration history
migrations=$(psql --no-password -Atc 'select count(*) from drizzle.__drizzle_migrations' "$DB_URL" 2>/dev/null || echo missing)
case $migrations in
'' | missing | 0) fail "drizzle.__drizzle_migrations is missing or empty" ;;
*) log info verify.migrations_ok "Migration history present" migrations="$migrations" ;;
esac

# 4. restored files
if [ -n "$FILES_DIR" ]; then
	if diff -r "$CONTENT/files" "$FILES_DIR" >/dev/null; then
		log info verify.files_ok "Restored files match the archive" \
			files="$(find "$FILES_DIR" -type f | wc -l | tr -d ' ')"
	else
		fail "Restored files differ from the archive" dir="$FILES_DIR"
	fi
fi

# 5. the app on the restored data
if [ -n "$APP_URL" ]; then
	if curl -fsS -m 20 "${APP_URL%/}/api/v1/health" >/dev/null; then
		log info verify.app_ok "Backend health check passed on the restored data" url="$APP_URL"
	else
		fail "Backend health check failed" url="$APP_URL"
	fi
fi

if [ $failures -gt 0 ]; then
	log error verify.failed "Restore verification FAILED" failures="$failures"
	exit 1
fi
log info verify.passed "Restore verification passed" tables="$tables" rows="$rows_total"
