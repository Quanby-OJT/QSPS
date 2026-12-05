#!/usr/bin/env bash
# ==========================================================
# QSPS backups (RON-243, TOR R166): shared helpers
# ==========================================================
# Sourced by backup.sh, restore.sh, verify-restore.sh, scheduler.sh,
# healthcheck.sh and the tests. Nothing here runs on its own.
#
# Targets Linux hosts (bash 4+, GNU or busybox userland). The tests also
# run under Git Bash on Windows.
# ==========================================================

# Archive names look like qsps-backup-20261206T180000Z.tar.gz.age
# (or .tar.gz.gpg). Retention reads the timestamp from the name only, so
# it never needs the destination to report file times.
BACKUP_NAME_PREFIX="qsps-backup-"
BACKUP_NAME_REGEX='^qsps-backup-([0-9]{8})T([0-9]{6})Z\.tar\.gz\.(age|gpg)$'

# ----------------------------------------------------------
# Structured logging: one JSON object per line on stderr.
#   log <level> <event> <message> [key=value ...]
# Docker keeps stderr in the container log, so `docker logs` and any log
# driver (awslogs/CloudWatch, journald) see every line. Ops alert on
# "level":"error" or "event":"backup.failed".
# ----------------------------------------------------------
json_escape() {
	local s=$1
	s=${s//\\/\\\\}
	s=${s//\"/\\\"}
	s=${s//$'\n'/\\n}
	s=${s//$'\r'/\\r}
	s=${s//$'\t'/\\t}
	printf '%s' "$s"
}

log() {
	local level=$1 event=$2 msg=$3
	shift 3
	local line kv key val
	line="{\"ts\":\"$(date -u +%Y-%m-%dT%H:%M:%SZ)\",\"level\":\"$level\",\"service\":\"qsps-backup\",\"event\":\"$(json_escape "$event")\",\"msg\":\"$(json_escape "$msg")\""
	for kv in "$@"; do
		key=${kv%%=*}
		val=${kv#*=}
		line+=",\"$(json_escape "$key")\":\"$(json_escape "$val")\""
	done
	line+="}"
	printf '%s\n' "$line" >&2
}

die() {
	log error "${2:-backup.error}" "$1"
	exit 1
}

# ----------------------------------------------------------
# Destinations. A value with "name:" in front (an rclone remote such as
# s3backup:qsps-backups/prod) goes through rclone; anything else is a
# local directory. A Windows drive path (C:/...) counts as local so the
# tests run under Git Bash.
# ----------------------------------------------------------
is_remote() {
	case $1 in
	[A-Za-z]:/* | [A-Za-z]:\\*) return 1 ;;
	*:*) return 0 ;;
	*) return 1 ;;
	esac
}

# List the archive names at a destination, one per line.
dest_list() {
	local dest=$1
	if is_remote "$dest"; then
		rclone lsf --files-only "$dest"
	else
		[ -d "$dest" ] || return 0
		(cd "$dest" && find . -maxdepth 1 -type f -name "${BACKUP_NAME_PREFIX}*" | sed 's|^\./||')
	fi
}

dest_put() { # <local file> <dest dir>
	local src=$1 dest=$2
	if is_remote "$dest"; then
		rclone copyto --checksum "$src" "${dest%/}/$(basename "$src")"
	else
		mkdir -p "$dest"
		cp "$src" "${dest%/}/$(basename "$src").partial"
		mv "${dest%/}/$(basename "$src").partial" "${dest%/}/$(basename "$src")"
	fi
}

dest_get() { # <dest dir> <name> <local dir>
	local dest=$1 name=$2 out=$3
	if is_remote "$dest"; then
		rclone copyto "${dest%/}/$name" "$out/$name"
	else
		cp "${dest%/}/$name" "$out/$name"
	fi
}

dest_delete() { # <dest dir> <name>
	local dest=$1 name=$2
	if is_remote "$dest"; then
		rclone deletefile "${dest%/}/$name"
	else
		rm -f "${dest%/}/$name"
	fi
}

# ----------------------------------------------------------
# Retention (AC3): grandfather-father-son by calendar day and month.
#   retention_select <keep_daily> <keep_monthly>  < names  > names to delete
# Keeps the newest archive of each of the newest <keep_daily> days, and the
# newest archive of each of the newest <keep_monthly> months. Everything
# else that matches the archive name pattern is printed for deletion.
# Names that do not match the pattern (sidecars, foreign files) are never
# printed, so pruning cannot remove something it does not understand.
# The newest archive is always kept, even when both counts are 0.
# ----------------------------------------------------------
retention_select() {
	local keep_daily=$1 keep_monthly=$2
	case $keep_daily$keep_monthly in
	*[!0-9]*) echo "retention_select: counts must be whole numbers" >&2; return 2 ;;
	esac
	local name day month
	local -a archives=()
	while IFS= read -r name || [ -n "$name" ]; do
		name=${name%$'\r'}
		[[ $name =~ $BACKUP_NAME_REGEX ]] && archives+=("${BASH_REMATCH[1]}${BASH_REMATCH[2]} $name")
	done
	[ ${#archives[@]} -gt 0 ] || return 0

	local -A keep=() seen_day=() seen_month=()
	local days=0 months=0 first=1 entry stamp
	# Newest first. The sort key is the YYYYMMDDHHMMSS stamp.
	while IFS= read -r entry; do
		stamp=${entry%% *}
		name=${entry#* }
		day=${stamp:0:8}
		month=${stamp:0:6}
		if [ $first -eq 1 ]; then
			keep[$name]=1
			first=0
		fi
		if [ -z "${seen_day[$day]:-}" ]; then
			seen_day[$day]=1
			if [ $days -lt "$keep_daily" ]; then
				keep[$name]=1
			fi
			days=$((days + 1))
		fi
		if [ -z "${seen_month[$month]:-}" ]; then
			seen_month[$month]=1
			if [ $months -lt "$keep_monthly" ]; then
				keep[$name]=1
			fi
			months=$((months + 1))
		fi
	done < <(printf '%s\n' "${archives[@]}" | LC_ALL=C sort -r)

	while IFS= read -r entry; do
		name=${entry#* }
		[ -n "${keep[$name]:-}" ] || printf '%s\n' "$name"
	done < <(printf '%s\n' "${archives[@]}" | LC_ALL=C sort)
}

# ----------------------------------------------------------
# Schedule (AC1).
#   seconds_until_next <now epoch> <"HH:MM[,HH:MM...]" in UTC>
# Prints the seconds until the next listed time of day (1..86400). UTC has
# no daylight saving, so plain arithmetic on the epoch is exact.
# ----------------------------------------------------------
seconds_until_next() {
	local now=$1 times=$2 sod best=86401 t h m delta
	local -a list=()
	sod=$((now % 86400))
	IFS=',' read -r -a list <<<"$times"
	for t in "${list[@]}"; do
		t=${t// /}
		[[ $t =~ ^([01][0-9]|2[0-3]):([0-5][0-9])$ ]] || { echo "bad time '$t' (want HH:MM UTC)" >&2; return 2; }
		h=$((10#${BASH_REMATCH[1]}))
		m=$((10#${BASH_REMATCH[2]}))
		delta=$((h * 3600 + m * 60 - sod))
		[ $delta -gt 0 ] || delta=$((delta + 86400))
		[ $delta -ge $best ] || best=$delta
	done
	[ $best -le 86400 ] || { echo "no times given" >&2; return 2; }
	echo "$best"
}

# ----------------------------------------------------------
# Encryption (AC3). Only PUBLIC keys are used here. The private key that
# opens an archive is kept off this host (see docs/ops/backups.md), so a
# copy of the host and its backups together still cannot be read.
# ----------------------------------------------------------

# Refuse a "public key" file that is actually a private key.
assert_public_key_file() {
	local file=$1
	[ -r "$file" ] || die "Recipient key file $file is missing or unreadable" backup.config_invalid
	if grep -q -e 'AGE-SECRET-KEY-' -e 'PRIVATE KEY' "$file"; then
		die "Recipient key file $file contains a PRIVATE key. Only the public key belongs on this host." backup.config_invalid
	fi
}

# encrypt_stream <age|gpg> <recipients file>   (stdin -> stdout)
encrypt_stream() {
	local mode=$1 recipients=$2
	case $mode in
	age)
		age --encrypt --recipients-file "$recipients"
		;;
	gpg)
		local home rc=0
		home=$(mktemp -d)
		chmod 700 "$home"
		GNUPGHOME=$home gpg --batch --no-tty --quiet --trust-model always \
			--recipient-file "$recipients" --encrypt --output - || rc=$?
		rm -r "$home"
		return $rc
		;;
	*)
		echo "unknown encryption mode: $mode" >&2
		return 2
		;;
	esac
}

# decrypt_file <file> <identity file|""> > plaintext
# age needs the private identity file. gpg uses the operator's keyring
# (GNUPGHOME) when no identity file is given, or imports it into a
# throw-away keyring when one is.
decrypt_file() {
	local file=$1 identity=$2
	case $file in
	*.age)
		[ -n "$identity" ] || die "Decrypting .age needs --identity <private key file>" restore.config_invalid
		age --decrypt --identity "$identity" "$file"
		;;
	*.gpg)
		if [ -n "$identity" ]; then
			local home rc=0
			home=$(mktemp -d)
			chmod 700 "$home"
			GNUPGHOME=$home gpg --batch --no-tty --quiet --import "$identity" &&
				GNUPGHOME=$home gpg --batch --no-tty --quiet --decrypt "$file" || rc=$?
			rm -r "$home"
			return $rc
		fi
		gpg --batch --no-tty --quiet --decrypt "$file"
		;;
	*) die "Unknown archive type: $file" restore.config_invalid ;;
	esac
}

# ----------------------------------------------------------
# Status file + alert hooks (AC5)
# ----------------------------------------------------------

# notify_failure <step> <message>
# Posts to BACKUP_ALERT_WEBHOOK_URL when set. The body carries a "text"
# field so Slack/Google Chat/Teams incoming webhooks show it as is, plus the
# structured fields for anything else. A webhook failure is logged and never
# hides the original failure.
notify_failure() {
	local step=$1 msg=$2 host
	host=${BACKUP_HOST_LABEL:-$(hostname 2>/dev/null || echo unknown)}
	[ -n "${BACKUP_ALERT_WEBHOOK_URL:-}" ] || return 0
	local body
	body="{\"text\":\"QSPS backup FAILED on $(json_escape "$host") at step $(json_escape "$step"): $(json_escape "$msg")\",\"event\":\"backup.failed\",\"host\":\"$(json_escape "$host")\",\"step\":\"$(json_escape "$step")\"}"
	if ! curl -fsS -m 20 -X POST -H 'Content-Type: application/json' --data "$body" "$BACKUP_ALERT_WEBHOOK_URL" >/dev/null; then
		log error backup.alert_failed "Could not deliver the failure alert to BACKUP_ALERT_WEBHOOK_URL"
	fi
}

# notify_success: pings BACKUP_HEARTBEAT_URL (a dead man's switch such as
# healthchecks.io or Cronitor). The monitor alerts when pings STOP, which
# also catches "the scheduler never ran", not only "the backup failed".
notify_success() {
	[ -n "${BACKUP_HEARTBEAT_URL:-}" ] || return 0
	curl -fsS -m 20 "$BACKUP_HEARTBEAT_URL" >/dev/null ||
		log warn backup.heartbeat_failed "Could not ping BACKUP_HEARTBEAT_URL"
}

# write_status <ok|failed> <step> <message> [archive]
write_status() {
	local status=$1 step=$2 msg=$3 archive=${4:-} dir=${BACKUP_STATE_DIR:-/var/lib/qsps-backup}
	mkdir -p "$dir"
	printf '{"ts":"%s","status":"%s","step":"%s","msg":"%s","archive":"%s"}\n' \
		"$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$status" "$(json_escape "$step")" "$(json_escape "$msg")" "$(json_escape "$archive")" \
		>"$dir/last-status.json.tmp"
	mv "$dir/last-status.json.tmp" "$dir/last-status.json"
	if [ "$status" = ok ]; then
		date -u +%s >"$dir/last-success"
	fi
}
