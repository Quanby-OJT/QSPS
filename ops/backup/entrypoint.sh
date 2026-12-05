#!/usr/bin/env bash
# ==========================================================
# QSPS backup container entrypoint (RON-243)
# ==========================================================
#   schedule     (default) run backup.sh every day at BACKUP_TIMES_UTC
#   backup       one backup now, then exit with its status
#   restore ...  restore.sh with the given options
#   verify ...   verify-restore.sh with the given options
#   healthcheck  exit 1 when the last backup failed or is too old
#
# The scheduler is a plain sleep loop rather than cron: busybox crond does
# not hand the container environment to its jobs, and writing DATABASE_URL
# to a file for it would put a secret on disk.
# ==========================================================
set -Eeuo pipefail

HERE=$(cd "$(dirname "$0")" && pwd)
# shellcheck source=ops/backup/lib.sh
. "$HERE/lib.sh"

STATE_DIR=${BACKUP_STATE_DIR:-/var/lib/qsps-backup}

schedule() {
	local times=${BACKUP_TIMES_UTC:-18:00} wait
	mkdir -p "$STATE_DIR"
	date -u +%s >"$STATE_DIR/scheduler-started"
	# Validate once up front so a typo fails loudly at start, not at 2am.
	seconds_until_next "$(date -u +%s)" "$times" >/dev/null ||
		die "BACKUP_TIMES_UTC='$times' is not a list of HH:MM times" backup.config_invalid
	log info scheduler.started "Backup scheduler running" times_utc="$times"
	if [ "${BACKUP_RUN_ON_START:-false}" = true ]; then
		"$HERE/backup.sh" || true
	fi
	while true; do
		wait=$(seconds_until_next "$(date -u +%s)" "$times")
		log info scheduler.waiting "Next backup scheduled" in_seconds="$wait"
		sleep "$wait"
		# A failed run is already logged, recorded and alerted by backup.sh.
		# The loop keeps going so the next day still gets its backup.
		"$HERE/backup.sh" || true
	done
}

healthcheck() {
	local max_age=$((${BACKUP_MAX_AGE_HOURS:-26} * 3600)) now last started
	now=$(date -u +%s)
	if [ -f "$STATE_DIR/last-status.json" ] && grep -q '"status":"failed"' "$STATE_DIR/last-status.json"; then
		echo "last backup failed: $(cat "$STATE_DIR/last-status.json")"
		return 1
	fi
	if [ -f "$STATE_DIR/last-success" ]; then
		last=$(cat "$STATE_DIR/last-success")
		if [ $((now - last)) -gt $max_age ]; then
			echo "last successful backup is older than ${BACKUP_MAX_AGE_HOURS:-26}h"
			return 1
		fi
		echo "ok"
		return 0
	fi
	# No backup yet: healthy only while the scheduler is younger than the limit.
	started=$(cat "$STATE_DIR/scheduler-started" 2>/dev/null || echo "$now")
	if [ $((now - started)) -gt $max_age ]; then
		echo "no successful backup since the scheduler started"
		return 1
	fi
	echo "waiting for the first backup"
}

cmd=${1:-schedule}
[ $# -eq 0 ] || shift
case $cmd in
schedule) schedule ;;
backup) exec "$HERE/backup.sh" ;;
restore) exec "$HERE/restore.sh" "$@" ;;
verify) exec "$HERE/verify-restore.sh" "$@" ;;
healthcheck) healthcheck ;;
*) exec "$cmd" "$@" ;;
esac
