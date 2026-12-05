#!/usr/bin/env bash
# ==========================================================
# QSPS backups (RON-243): gather the "setup files" for an archive
# ==========================================================
#   stage-setup.sh <repo root> <out dir>
#
# The single list of what counts as installation/setup files. Used by the
# backup image build (ops/backup/Dockerfile) and by the tests. Everything
# here is already in git and holds no secrets: env TEMPLATES only, never a
# real .env, and no certificates or keys.
# ==========================================================
set -Eeuo pipefail

SRC=${1:?usage: stage-setup.sh <repo root> <out dir>}
OUT=${2:?usage: stage-setup.sh <repo root> <out dir>}
mkdir -p "$OUT"

copy() { # <relative path>: file or directory, kept at the same relative path
	local rel=$1
	if [ -e "$SRC/$rel" ]; then
		mkdir -p "$OUT/$(dirname "$rel")"
		cp -R "$SRC/$rel" "$OUT/$rel"
	else
		echo "stage-setup: $rel not found, skipped" >&2
	fi
}

# Deployment
copy docker-compose.yml
copy docker-compose.production.yml
copy docker-compose.staging.yml
copy apps/backend/Dockerfile
copy apps/web/Dockerfile
copy nginx/nginx.conf
copy nginx/nginx.dev.conf
# Environment templates (names and comments only, no values that matter)
copy .env.example
copy apps/backend/.env.example
copy apps/web/.env.example
copy apps/mobile/.env.example
copy packages/db/.env.example
# Database migrations: the schema history the dump was made from
copy packages/db/drizzle.config.ts
copy packages/db/src/migrations
# The backup and restore tooling itself, and its runbook
for f in backup.sh restore.sh verify-restore.sh lib.sh entrypoint.sh post-restore.sql \
	stage-setup.sh Dockerfile Dockerfile.dockerignore recipients.example rclone.conf.example; do
	copy "ops/backup/$f"
done
copy ops/backup/systemd
copy docs/ops/backups.md

# Never ship a real env file or key material, whatever the list above says.
bad=$(find "$OUT" -type f \( -name '.env' -o -name '.env.local' -o -name '.env.*.local' \
	-o -name '.env.production' -o -name '*.pem' -o -name '*.key' -o -name '*.p12' \) -print)
if [ -n "$bad" ]; then
	echo "stage-setup: refusing secret-looking files: $bad" >&2
	exit 1
fi
echo "stage-setup: $(find "$OUT" -type f | wc -l | tr -d ' ') setup files staged in $OUT" >&2
