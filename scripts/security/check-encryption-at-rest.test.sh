#!/usr/bin/env bash
#
# Tests for check-encryption-at-rest.sh with stubbed findmnt, lsblk,
# cryptsetup, zfs, docker and aws. Nothing touches the real disks or AWS.
#
# Usage: bash scripts/security/check-encryption-at-rest.test.sh

set -euo pipefail

HERE=$(cd "$(dirname "$0")" && pwd)
SCRIPT="$HERE/check-encryption-at-rest.sh"

WORK=$(mktemp -d)
trap 'rm -r "$WORK"' EXIT

# Real directories, because the script checks that a path exists.
PG="$WORK/data/pgdata"
UP="$WORK/data/uploads"
mkdir -p "$PG" "$UP"

TESTS=0
FAILED=0
OUT=""
STATUS=0

# stub NAME: the body comes from stdin.
stub() {
	{
		printf '#!/usr/bin/env bash\n'
		cat
	} >"$STUBS/$1"
	chmod +x "$STUBS/$1"
}

new_case() {
	STUBS=$(mktemp -d "$WORK/stubs.XXXXXX")
}

run() {
	set +e
	OUT=$(PATH="$STUBS:$PATH" QSPS_PGDATA_PATH="$PG" QSPS_UPLOADS_PATH="$UP" bash "$SCRIPT" "$@" 2>&1)
	STATUS=$?
	set -e
}

check() {
	# check NAME EXPECTED_STATUS GREP_PATTERN...
	local name=$1 expected=$2 pattern ok=1
	shift 2
	TESTS=$((TESTS + 1))
	[ "$STATUS" -eq "$expected" ] || ok=0
	for pattern in "$@"; do
		printf '%s\n' "$OUT" | grep -Eq -- "$pattern" || ok=0
	done
	if [ "$ok" -eq 1 ]; then
		printf 'ok   %s\n' "$name"
	else
		FAILED=$((FAILED + 1))
		printf 'FAIL %s (exit %s, expected %s)\n' "$name" "$STATUS" "$expected"
		printf '%s\n' "$OUT" | sed 's/^/     | /'
	fi
}

# findmnt answering the same filesystem for every path.
findmnt_says() {
	stub findmnt <<EOF
printf '%s\n' "$1"
EOF
}

# --- LUKS directly under the filesystem ------------------------------------
new_case
findmnt_says "/dev/mapper/qsps_crypt ext4 /srv/qsps"
stub lsblk <<'EOF'
case "$*" in
	*--inverse*NAME,TYPE\ *) printf 'qsps_crypt crypt\nsdb disk\n' ;;
	*NAME,TYPE,FSTYPE,MOUNTPOINT*) printf 'NAME TYPE FSTYPE MOUNTPOINT\nqsps_crypt crypt ext4 /srv/qsps\n`-sdb disk crypto_LUKS\n' ;;
esac
EOF
stub cryptsetup <<'EOF'
printf '/dev/mapper/%s is active and is in use.\n  type:    LUKS2\n  cipher:  aes-xts-plain64\n  keysize: 512 bits\n  key location: keyring\n  device:  /dev/sdb\n' "$2"
EOF
run
check "LUKS: both paths pass" 0 "^PASS +pgdata .*dm-crypt device qsps_crypt" "^PASS +uploads " "summary: 2 pass, 0 fail, 0 unknown"
run --evidence
check "LUKS: --evidence prints lsblk and cryptsetup status" 0 "cryptsetup status qsps_crypt" "type: +LUKS2" "cipher: +aes-xts-plain64" "crypto_LUKS"
printf '%s\n' "$OUT" | grep -q "key location" && { FAILED=$((FAILED + 1)); echo "FAIL evidence filter leaked an unfiltered cryptsetup line"; }
TESTS=$((TESTS + 1))

# --- LVM on LUKS --------------------------------------------------------------
new_case
findmnt_says "/dev/mapper/vg0-data xfs /srv/qsps"
stub lsblk <<'EOF'
case "$*" in
	*--inverse*NAME,TYPE\ *) printf 'vg0-data lvm\ncryptpv crypt\nnvme1n1 disk\n' ;;
esac
EOF
run
check "LVM on LUKS passes" 0 "^PASS +pgdata .*dm-crypt device cryptpv"

# --- btrfs subvolume on LUKS -------------------------------------------------
new_case
findmnt_says "/dev/mapper/cryptdata[/@qsps] btrfs /srv/qsps"
stub lsblk <<'EOF'
case "$*" in
	*--inverse*NAME,TYPE\ /dev/mapper/cryptdata) printf 'cryptdata crypt\nsdc disk\n' ;;
	*) exit 32 ;;
esac
EOF
run
check "btrfs subvolume source is stripped to its device" 0 "^PASS +uploads .*dm-crypt device cryptdata"

# --- plain disk ---------------------------------------------------------------
new_case
findmnt_says "/dev/sdb1 ext4 /data"
stub lsblk <<'EOF'
case "$*" in
	*--inverse*NAME,TYPE\ *) printf 'sdb1 part\nsdb disk\n' ;;
	*MODEL*) printf 'QEMU HARDDISK\n' ;;
esac
EOF
run
check "plain disk fails" 1 "^FAIL +pgdata .*has no dm-crypt layer" "summary: 0 pass, 2 fail"

# --- missing path -------------------------------------------------------------
new_case
findmnt_says "/dev/mapper/qsps_crypt ext4 /srv/qsps"
stub lsblk <<'EOF'
printf 'qsps_crypt crypt\n'
EOF
run --pgdata "$WORK/does-not-exist"
check "missing path fails" 1 "^FAIL +pgdata .*does not exist" "^PASS +uploads "

# --- overlay / tmpfs ----------------------------------------------------------
new_case
findmnt_says "overlay overlay /"
run
check "overlay (container layer) fails" 1 "^FAIL +pgdata .*not a block device"
new_case
findmnt_says "tmpfs tmpfs /tmp"
run
check "tmpfs fails" 1 "^FAIL +uploads .*memory-backed"

# --- encrypting filesystems ----------------------------------------------------
new_case
findmnt_says "/home/qsps/.cipher fuse.gocryptfs /srv/qsps"
run
check "gocryptfs passes" 0 "^PASS +pgdata .*fuse.gocryptfs"
new_case
findmnt_says "tank/qsps zfs /srv/qsps"
stub zfs <<'EOF'
printf 'aes-256-gcm\n'
EOF
run
check "ZFS with encryption passes" 0 "^PASS +pgdata .*ZFS native encryption \(aes-256-gcm\)"
new_case
findmnt_says "tank/qsps zfs /srv/qsps"
stub zfs <<'EOF'
printf 'off\n'
EOF
run
check "ZFS without encryption fails" 1 "^FAIL +pgdata .*encryption=off"

# --- AWS EBS --------------------------------------------------------------------
ebs_lsblk() {
	stub lsblk <<'EOF'
case "$*" in
	*--inverse*NAME,TYPE\ *) printf 'nvme1n1 disk\n' ;;
	*MODEL*) printf 'Amazon Elastic Block Store              \n' ;;
	*SERIAL*) printf 'vol0123456789abcdef0\n' ;;
esac
EOF
}
new_case
findmnt_says "/dev/nvme1n1 ext4 /srv/qsps"
ebs_lsblk
run
check "EBS without --check-ebs is UNKNOWN (exit 2)" 2 "^UNKNOWN +pgdata .*EBS volume vol-0123456789abcdef0.*--check-ebs"
stub aws <<'EOF'
case "$*" in
	"ec2 describe-volumes --volume-ids vol-0123456789abcdef0 "*) printf 'True\n' ;;
	*) exit 254 ;;
esac
EOF
run --check-ebs
check "EBS with --check-ebs and Encrypted=true passes" 0 "^PASS +pgdata .*Encrypted=true"
stub aws <<'EOF'
printf 'False\n'
EOF
run --check-ebs
check "EBS with Encrypted=false fails" 1 "^FAIL +uploads .*Encrypted=false"
stub aws <<'EOF'
exit 255
EOF
run --check-ebs
check "EBS with no API answer is UNKNOWN" 2 "^UNKNOWN +pgdata .*did not answer"

# --- managed services ------------------------------------------------------------
new_case
stub aws <<'EOF'
case "$*" in
	"rds describe-db-instances --db-instance-identifier qsps-prod "*) printf 'True\tarn:aws:kms:ap-southeast-1:111111111111:key/example\n' ;;
	"rds describe-db-instances --db-instance-identifier qsps-old "*) printf 'False\tNone\n' ;;
	"s3api get-bucket-encryption --bucket qsps-private "*) printf 'aws:kms\n' ;;
	"s3api get-bucket-encryption --bucket qsps-none "*) exit 254 ;;
	*) exit 254 ;;
esac
EOF
run --no-pgdata --no-uploads --rds-instance qsps-prod --s3-bucket qsps-private
check "RDS encrypted + S3 SSE-KMS pass" 0 "^PASS +rds qsps-prod: StorageEncrypted=true" "^PASS +s3 qsps-private: default encryption aws:kms"
run --no-pgdata --no-uploads --rds-instance qsps-old
check "unencrypted RDS fails" 1 "^FAIL +rds qsps-old"
run --no-pgdata --no-uploads --s3-bucket qsps-none
check "S3 with no answer is UNKNOWN" 2 "^UNKNOWN +s3 qsps-none"

# --- docker volume resolution -----------------------------------------------------
new_case
stub docker <<EOF
case "\$*" in
	"volume inspect --format {{ .Mountpoint }} qsps_pgdata") printf '%s\n' "$PG" ;;
	*) exit 1 ;;
esac
EOF
findmnt_says "/dev/mapper/qsps_crypt ext4 /var/lib/docker"
stub lsblk <<'EOF'
printf 'qsps_crypt crypt\nsdb disk\n'
EOF
run --no-pgdata --no-uploads --docker-volume pgdata=qsps_pgdata
check "docker volume resolves to its mountpoint" 0 "^PASS +pgdata $PG: on dm-crypt"
run --no-pgdata --no-uploads --docker-volume pgdata=missing_volume
check "missing docker volume fails" 1 "^FAIL +pgdata volume:missing_volume: docker volume not found"
run --path "backups=$WORK/data"
check "--path adds a labelled location" 0 "^PASS +backups $WORK/data" "summary: 3 pass"

# --- usage ---------------------------------------------------------------------------
new_case
run --bogus
check "unknown option exits 2" 2 "unknown option: --bogus"
run --no-pgdata --no-uploads
check "nothing to check exits 2" 2 "nothing to check"
run --path nolabel
check "--path without LABEL= exits 2" 2 "expected LABEL=VALUE"
run --help
check "--help prints usage" 0 "Usage:" "--check-ebs"

printf '\n%d tests, %d failed\n' "$TESTS" "$FAILED"
[ "$FAILED" -eq 0 ]
