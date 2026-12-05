#!/usr/bin/env bash
# Unit tests for ops/backup/lib.sh: retention, schedule, logging, key checks.
# No database, network or encryption tool needed.
#   bash ops/backup/test/lib.test.sh
set -Euo pipefail

HERE=$(cd "$(dirname "$0")" && pwd)
# shellcheck source=ops/backup/lib.sh
. "$HERE/../lib.sh"

pass=0
failed=0
check() { # <name> <expected> <actual>
	if [ "$2" == "$3" ]; then
		pass=$((pass + 1))
	else
		failed=$((failed + 1))
		printf 'FAIL: %s\n  expected: %s\n  actual:   %s\n' "$1" "$2" "$3"
	fi
}
n() { printf 'qsps-backup-%s.tar.gz.age' "$1"; }

# ---------- retention: small hand-checked case ----------
input=$(printf '%s\n' "$(n 20260101T180000Z)" "$(n 20260115T180000Z)" "$(n 20260131T180000Z)" \
	"$(n 20260210T180000Z)" "$(n 20260228T180000Z)" "$(n 20260301T180000Z)" \
	"$(n 20260302T060000Z)" "$(n 20260302T180000Z)" "$(n 20260303T180000Z)")
got=$(retention_select 3 2 <<<"$input" | tr '\n' ' ')
want="$(n 20260101T180000Z) $(n 20260115T180000Z) $(n 20260131T180000Z) $(n 20260210T180000Z) $(n 20260302T060000Z) "
check "3 daily + 2 monthly deletes the right archives" "$want" "$got"

# ---------- retention: defaults over 400 consecutive days ----------
input=$(for i in $(seq 0 399); do n "$(date -u -d "2025-11-01 + $i days" +%Y%m%d)T180000Z"; echo; done)
deleted=$(retention_select 30 12 <<<"$input")
kept=$(comm -23 <(sort <<<"$input") <(sort <<<"$deleted"))
check "30 daily + 12 monthly over 400 days keeps 40" 40 "$(wc -l <<<"$kept" | tr -d ' ')"
recent=$(awk -F'[-T]' '$3 >= 20261106' <<<"$kept" | wc -l | tr -d ' ')
check "the last 30 days are all kept" 30 "$recent"
check "day 31 back (not a month end) dropped" 0 "$(grep -c "$(n 20261105T180000Z)" <<<"$kept" || true)"
check "month-end Jan 2026 kept as a monthly" 1 "$(grep -c "$(n 20260131T180000Z)" <<<"$kept")"
check "month-end Dec 2025 dropped (13th month)" 0 "$(grep -c "$(n 20251231T180000Z)" <<<"$kept" || true)"
check "mid-month Oct 2026 dropped" 0 "$(grep -c "$(n 20261015T180000Z)" <<<"$kept" || true)"
check "newest kept" 1 "$(grep -c "$(n 20261205T180000Z)" <<<"$kept")"

# ---------- retention: never touches what it does not recognise ----------
input=$(printf '%s\n' "$(n 20260101T180000Z).sha256" "notes.txt" "qsps-backup-latest.tar.gz.age" \
	"$(n 20260101T180000Z)" "$(n 20260102T180000Z)" "qsps-backup-20260103T180000Z.tar.gz.gpg")
got=$(retention_select 1 0 <<<"$input" | tr '\n' ' ')
check "only matching archives are pruned (gpg and age alike)" "$(n 20260101T180000Z) $(n 20260102T180000Z) " "$got"

# ---------- retention: zero counts still keep the newest ----------
got=$(retention_select 0 0 <<<"$(printf '%s\n' "$(n 20260101T180000Z)" "$(n 20260102T180000Z)")")
check "0/0 keeps the newest" "$(n 20260101T180000Z)" "$got"
check "empty input prints nothing" "" "$(retention_select 30 12 </dev/null)"
retention_select x 1 </dev/null 2>/dev/null
check "non-numeric count is refused" 2 $?
check "CRLF listing still parsed" "$(n 20260101T180000Z)" \
	"$(printf '%s\r\n%s\r\n' "$(n 20260101T180000Z)" "$(n 20260102T180000Z)" | retention_select 1 0)"

# ---------- retention applied to a directory of fake dated files ----------
tmp=$(mktemp -d)
trap 'rm -r "$tmp"' EXIT
for d in 20260105 20260110 20260131 20260201 20260202 20260203; do
	: >"$tmp/$(n "${d}T180000Z")"
	: >"$tmp/$(n "${d}T180000Z").sha256"
done
: >"$tmp/README.txt"
while IFS= read -r old; do
	dest_delete "$tmp" "$old"
	dest_delete "$tmp" "$old.sha256"
done < <(dest_list "$tmp" | retention_select 2 2)
check "directory prune leaves 2 daily + Jan month-end, with sidecars and foreign files" \
	"README.txt $(n 20260131T180000Z) $(n 20260131T180000Z).sha256 $(n 20260202T180000Z) $(n 20260202T180000Z).sha256 $(n 20260203T180000Z) $(n 20260203T180000Z).sha256 " \
	"$(cd "$tmp" && LC_ALL=C ls | tr '\n' ' ')"

# ---------- schedule ----------
day=$(date -u -d 2026-12-06T00:00:00Z +%s)
check "17:00 -> 18:00 is 1h" 3600 "$(seconds_until_next $((day + 17 * 3600)) 18:00)"
check "exactly 18:00 waits a full day" 86400 "$(seconds_until_next $((day + 18 * 3600)) 18:00)"
check "19:00 with 06:00,18:00 -> 11h" 39600 "$(seconds_until_next $((day + 19 * 3600)) '06:00, 18:00')"
check "05:30 with 06:00,18:00 -> 30m" 1800 "$(seconds_until_next $((day + 5 * 3600 + 1800)) 06:00,18:00)"
seconds_until_next "$day" 25:00 >/dev/null 2>&1
check "bad time refused" 2 $?

# ---------- destinations ----------
is_remote "s3backup:qsps/prod" && r=remote || r=local
check "rclone remote detected" remote "$r"
is_remote "/var/backups/qsps" && r=remote || r=local
check "absolute path is local" local "$r"
is_remote "C:/backups" && r=remote || r=local
check "windows drive path is local" local "$r"

# ---------- logging ----------
line=$(log error backup.failed 'say "hi"
next' step=db 2>&1)
check "log line is one JSON line with escaped quotes and newline" \
	'"level":"error","service":"qsps-backup","event":"backup.failed","msg":"say \"hi\"\nnext","step":"db"}' \
	"${line#*Z\",}"

# ---------- key safety ----------
printf 'AGE-SECRET-KEY-1QQQQ\n' >"$tmp/recipients"
(assert_public_key_file "$tmp/recipients") 2>/dev/null
check "a private age key is refused as recipients" 1 $?
printf -- '-----BEGIN PGP PRIVATE KEY BLOCK-----\n' >"$tmp/recipients"
(assert_public_key_file "$tmp/recipients") 2>/dev/null
check "a private gpg key is refused as recipients" 1 $?
printf 'age1qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq\n' >"$tmp/recipients"
(assert_public_key_file "$tmp/recipients") 2>/dev/null
check "a public age recipient is accepted" 0 $?

# ---------- status file ----------
BACKUP_STATE_DIR="$tmp/state" write_status failed upload "boom" a.tar.gz.age
check "failed status recorded" 1 "$(grep -c '"status":"failed","step":"upload"' "$tmp/state/last-status.json")"
check "failure does not touch last-success" no "$([ -f "$tmp/state/last-success" ] && echo yes || echo no)"
BACKUP_STATE_DIR="$tmp/state" write_status ok done "fine" a.tar.gz.age
check "success writes last-success" yes "$([ -s "$tmp/state/last-success" ] && echo yes || echo no)"

echo "lib.test.sh: $pass passed, $failed failed"
[ $failed -eq 0 ]
