#!/usr/bin/env bash
#
# RON-246 / TOR R177: check that QSPS data at rest sits on encrypted storage.
#
# For each data location it reports one line:
#
#   PASS     <label> <where>: <why it is encrypted>
#   FAIL     <label> <where>: <why it is not>
#   UNKNOWN  <label> <where>: <what could not be checked>
#
# Exit status: 0 every location PASS, 1 at least one FAIL, 2 no FAIL but at
# least one UNKNOWN (or a usage error). Run it on the host that holds the data,
# as root (cryptsetup and docker need it), and keep the output as AC1 evidence.
# See docs/ops/encryption-at-rest.md.
#
# Local paths (self-managed Linux host, docker volumes, bind mounts):
#   A path PASSes when the filesystem it lives on is backed by a dm-crypt
#   device (LUKS or plain; LVM-on-LUKS and LUKS-on-LVM both count), or is an
#   encrypting filesystem (ZFS native encryption, ecryptfs, gocryptfs, cryfs).
#   On AWS, an EBS volume cannot be judged from inside the instance; with
#   --check-ebs the script asks the EC2 API (needs the aws CLI and
#   ec2:DescribeVolumes), otherwise it reports UNKNOWN.
#
# Managed services (the data is not on this host):
#   --rds-instance ID   PASS when the RDS instance has StorageEncrypted=true.
#   --s3-bucket NAME    PASS when the bucket has default encryption (SSE-S3 or
#                       SSE-KMS). AWS has applied SSE-S3 to new objects in
#                       every bucket since January 2023; the script still
#                       reports what the bucket says.
#
# Usage:
#   check-encryption-at-rest.sh [options]
#
#   --pgdata PATH             Postgres data directory   (default: $QSPS_PGDATA_PATH or /srv/qsps/pgdata)
#   --uploads PATH            uploads directory          (default: $QSPS_UPLOADS_PATH or /srv/qsps/uploads)
#   --path LABEL=PATH         another path to check (repeatable), e.g. backups=/srv/qsps/backups-staging
#   --docker-volume LABEL=VOL a docker named volume, resolved with `docker volume inspect` (repeatable)
#   --no-pgdata               Postgres is not on this host (managed DB); skip the pgdata path
#   --no-uploads              uploads are not on this host (STORAGE_DRIVER=s3); skip the uploads path
#   --rds-instance ID         check an RDS instance (repeatable)
#   --s3-bucket NAME          check an S3 bucket's default encryption (repeatable)
#   --check-ebs               resolve EBS-backed paths through the EC2 API instead of reporting UNKNOWN
#   --evidence                also print lsblk / cryptsetup status output for the record
#   -h, --help                show this help
#
# Read-only: it runs findmnt, lsblk, cryptsetup status, zfs get, docker volume
# inspect and aws describe/get calls. It prints device names and mount points,
# never key material.

set -euo pipefail

PROG=$(basename "$0")

usage() {
	sed -n '2,/^set -euo/{/^set -euo/d;s/^# \{0,1\}//;p}' "$0"
}

die_usage() {
	printf '%s: %s\n' "$PROG" "$1" >&2
	printf 'Run %s --help for usage.\n' "$PROG" >&2
	exit 2
}

have() { command -v "$1" >/dev/null 2>&1; }

PGDATA_PATH=${QSPS_PGDATA_PATH:-/srv/qsps/pgdata}
UPLOADS_PATH=${QSPS_UPLOADS_PATH:-/srv/qsps/uploads}
CHECK_PGDATA=1
CHECK_UPLOADS=1
CHECK_EBS=0
EVIDENCE=0
EXTRA_PATHS=()
DOCKER_VOLUMES=()
RDS_INSTANCES=()
S3_BUCKETS=()

need_value() {
	[ "$#" -ge 2 ] && [ -n "$2" ] || die_usage "$1 needs a value"
}

while [ "$#" -gt 0 ]; do
	case "$1" in
		--pgdata) need_value "$@"; PGDATA_PATH=$2; shift 2 ;;
		--uploads) need_value "$@"; UPLOADS_PATH=$2; shift 2 ;;
		--path) need_value "$@"; EXTRA_PATHS+=("$2"); shift 2 ;;
		--docker-volume) need_value "$@"; DOCKER_VOLUMES+=("$2"); shift 2 ;;
		--no-pgdata) CHECK_PGDATA=0; shift ;;
		--no-uploads) CHECK_UPLOADS=0; shift ;;
		--rds-instance) need_value "$@"; RDS_INSTANCES+=("$2"); shift 2 ;;
		--s3-bucket) need_value "$@"; S3_BUCKETS+=("$2"); shift 2 ;;
		--check-ebs) CHECK_EBS=1; shift ;;
		--evidence) EVIDENCE=1; shift ;;
		-h | --help) usage; exit 0 ;;
		*) die_usage "unknown option: $1" ;;
	esac
done

for spec in ${EXTRA_PATHS[@]+"${EXTRA_PATHS[@]}"} ${DOCKER_VOLUMES[@]+"${DOCKER_VOLUMES[@]}"}; do
	case "$spec" in
		?*=?*) ;;
		*) die_usage "expected LABEL=VALUE, got: $spec" ;;
	esac
done

PASSES=0
FAILS=0
UNKNOWNS=0

report() {
	# report STATUS LABEL WHERE REASON
	printf '%-8s %s %s: %s\n' "$1" "$2" "$3" "$4"
	case "$1" in
		PASS) PASSES=$((PASSES + 1)) ;;
		FAIL) FAILS=$((FAILS + 1)) ;;
		*) UNKNOWNS=$((UNKNOWNS + 1)) ;;
	esac
}

evidence() {
	[ "$EVIDENCE" -eq 1 ] || return 0
	printf '    | %s\n' "$@"
}

# Prints the dm-crypt device name when DEVICE or any device beneath it
# (lsblk --inverse walks from the filesystem down to the disk) is a crypt
# mapping. Returns 1 when there is none.
crypt_ancestor() {
	local device=$1 name type
	while read -r name type; do
		if [ "$type" = "crypt" ]; then
			printf '%s\n' "$name"
			return 0
		fi
	done < <(lsblk --inverse --noheadings --raw --output NAME,TYPE "$device" 2>/dev/null || true)
	return 1
}

# AWS EBS: the NVMe/Xen model string says so, and the serial is the volume id
# without its dash (vol0123... for vol-0123...).
ebs_volume_id() {
	local device=$1 disk model serial
	disk=$(lsblk --inverse --noheadings --raw --output NAME,TYPE "$device" 2>/dev/null | awk '$2 == "disk" { print $1; exit }')
	[ -n "$disk" ] || return 1
	model=$(lsblk --nodeps --noheadings --output MODEL "/dev/$disk" 2>/dev/null | sed 's/[[:space:]]*$//')
	case "$model" in
		*"Elastic Block Store"*) ;;
		*) return 1 ;;
	esac
	serial=$(lsblk --nodeps --noheadings --output SERIAL "/dev/$disk" 2>/dev/null | tr -d '[:space:]')
	case "$serial" in
		vol-*) printf '%s\n' "$serial" ;;
		vol*) printf 'vol-%s\n' "${serial#vol}" ;;
		*) printf 'unknown\n' ;;
	esac
}

check_path() {
	local label=$1 path=$2 line source fstype target device mapper volume encrypted dataset value

	if [ ! -e "$path" ]; then
		report FAIL "$label" "$path" "path does not exist (set the right path, or --no-$label for managed storage)"
		return
	fi
	if ! have findmnt; then
		report UNKNOWN "$label" "$path" "findmnt (util-linux) is not installed"
		return
	fi

	line=$(findmnt --noheadings --raw --output SOURCE,FSTYPE,TARGET --target "$path" 2>/dev/null | head -n 1 || true)
	if [ -z "$line" ]; then
		report UNKNOWN "$label" "$path" "findmnt could not resolve the filesystem"
		return
	fi
	read -r source fstype target <<<"$line"
	evidence "findmnt: source=$source fstype=$fstype mountpoint=$target"

	case "$fstype" in
		ecryptfs | fuse.gocryptfs | fuse.cryfs)
			report PASS "$label" "$path" "encrypting filesystem $fstype mounted at $target"
			return
			;;
		zfs)
			dataset=$source
			if have zfs; then
				value=$(zfs get -H -o value encryption "$dataset" 2>/dev/null || true)
				evidence "zfs get encryption $dataset: ${value:-<no answer>}"
				case "$value" in
					'' ) report UNKNOWN "$label" "$path" "zfs did not report encryption for dataset $dataset" ;;
					off) report FAIL "$label" "$path" "ZFS dataset $dataset has encryption=off" ;;
					*) report PASS "$label" "$path" "ZFS native encryption ($value) on dataset $dataset" ;;
				esac
			else
				report UNKNOWN "$label" "$path" "ZFS dataset $dataset, but the zfs command is not available"
			fi
			return
			;;
		tmpfs | ramfs)
			report FAIL "$label" "$path" "$fstype is memory-backed: the data is not persisted, so it is not a valid production location"
			return
			;;
	esac

	# btrfs reports subvolumes as /dev/xxx[/subvol].
	device=${source%%\[*}
	case "$device" in
		/dev/*) ;;
		*)
			report FAIL "$label" "$path" "filesystem $fstype from '$source' is not a block device and not a known encrypting filesystem"
			return
			;;
	esac
	if ! have lsblk; then
		report UNKNOWN "$label" "$path" "lsblk (util-linux) is not installed"
		return
	fi

	if mapper=$(crypt_ancestor "$device"); then
		if [ "$EVIDENCE" -eq 1 ]; then
			evidence "lsblk --inverse $device:"
			while IFS= read -r line; do evidence "  $line"; done < <(lsblk --inverse --output NAME,TYPE,FSTYPE,MOUNTPOINT "$device" 2>/dev/null || true)
			if have cryptsetup; then
				evidence "cryptsetup status $mapper:"
				while IFS= read -r line; do evidence "  $line"; done < <(cryptsetup status "$mapper" 2>/dev/null | grep -Ei '^/|type:|cipher:|keysize:|device:|mode:' || true)
			fi
		fi
		report PASS "$label" "$path" "on dm-crypt device $mapper ($fstype mounted at $target)"
		return
	fi

	if volume=$(ebs_volume_id "$device"); then
		if [ "$CHECK_EBS" -eq 1 ] && [ "$volume" != "unknown" ] && have aws; then
			encrypted=$(aws ec2 describe-volumes --volume-ids "$volume" --query 'Volumes[0].Encrypted' --output text 2>/dev/null || true)
			evidence "aws ec2 describe-volumes $volume Encrypted=${encrypted:-<no answer>}"
			case "$encrypted" in
				True | true) report PASS "$label" "$path" "on EBS volume $volume with Encrypted=true" ;;
				False | false) report FAIL "$label" "$path" "on EBS volume $volume with Encrypted=false" ;;
				*) report UNKNOWN "$label" "$path" "on EBS volume $volume; the EC2 API did not answer (credentials or ec2:DescribeVolumes)" ;;
			esac
		else
			report UNKNOWN "$label" "$path" "on EBS volume $volume; rerun with --check-ebs (aws CLI) or check it in the EC2 console"
		fi
		return
	fi

	report FAIL "$label" "$path" "device $device ($fstype mounted at $target) has no dm-crypt layer"
}

check_docker_volume() {
	local label=${1%%=*} volume=${1#*=} mountpoint
	if ! have docker; then
		report UNKNOWN "$label" "volume:$volume" "docker is not installed"
		return
	fi
	mountpoint=$(docker volume inspect --format '{{ .Mountpoint }}' "$volume" 2>/dev/null || true)
	if [ -z "$mountpoint" ]; then
		report FAIL "$label" "volume:$volume" "docker volume not found"
		return
	fi
	check_path "$label" "$mountpoint"
}

check_rds() {
	local instance=$1 answer
	if ! have aws; then
		report UNKNOWN rds "$instance" "the aws CLI is not installed"
		return
	fi
	answer=$(aws rds describe-db-instances --db-instance-identifier "$instance" \
		--query 'DBInstances[0].[StorageEncrypted,KmsKeyId]' --output text 2>/dev/null || true)
	evidence "aws rds describe-db-instances $instance: ${answer:-<no answer>}"
	case "$answer" in
		True* | true*) report PASS rds "$instance" "StorageEncrypted=true (KMS key ${answer#*[[:space:]]})" ;;
		False* | false*) report FAIL rds "$instance" "StorageEncrypted=false; an RDS instance cannot be encrypted in place (see the doc: snapshot, copy with KMS, restore)" ;;
		*) report UNKNOWN rds "$instance" "the RDS API did not answer (credentials or rds:DescribeDBInstances)" ;;
	esac
}

check_s3() {
	local bucket=$1 answer
	if ! have aws; then
		report UNKNOWN s3 "$bucket" "the aws CLI is not installed"
		return
	fi
	answer=$(aws s3api get-bucket-encryption --bucket "$bucket" \
		--query 'ServerSideEncryptionConfiguration.Rules[0].ApplyServerSideEncryptionByDefault.SSEAlgorithm' \
		--output text 2>/dev/null || true)
	evidence "aws s3api get-bucket-encryption $bucket: ${answer:-<no answer>}"
	case "$answer" in
		aws:kms | aws:kms:dsse | AES256) report PASS s3 "$bucket" "default encryption $answer" ;;
		'' | None) report UNKNOWN s3 "$bucket" "no default-encryption answer (credentials or s3:GetEncryptionConfiguration)" ;;
		*) report UNKNOWN s3 "$bucket" "unrecognised default encryption '$answer'" ;;
	esac
}

if [ "$CHECK_PGDATA" -eq 1 ]; then check_path pgdata "$PGDATA_PATH"; fi
if [ "$CHECK_UPLOADS" -eq 1 ]; then check_path uploads "$UPLOADS_PATH"; fi
for spec in ${EXTRA_PATHS[@]+"${EXTRA_PATHS[@]}"}; do check_path "${spec%%=*}" "${spec#*=}"; done
for spec in ${DOCKER_VOLUMES[@]+"${DOCKER_VOLUMES[@]}"}; do check_docker_volume "$spec"; done
for instance in ${RDS_INSTANCES[@]+"${RDS_INSTANCES[@]}"}; do check_rds "$instance"; done
for bucket in ${S3_BUCKETS[@]+"${S3_BUCKETS[@]}"}; do check_s3 "$bucket"; done

TOTAL=$((PASSES + FAILS + UNKNOWNS))
if [ "$TOTAL" -eq 0 ]; then
	die_usage "nothing to check (every location was skipped)"
fi

printf 'summary: %d pass, %d fail, %d unknown (host %s, %s)\n' \
	"$PASSES" "$FAILS" "$UNKNOWNS" "$(hostname 2>/dev/null || echo unknown)" "$(date -u +%Y-%m-%dT%H:%M:%SZ)"

if [ "$FAILS" -gt 0 ]; then exit 1; fi
if [ "$UNKNOWNS" -gt 0 ]; then exit 2; fi
exit 0
