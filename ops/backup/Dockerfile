# ==========================================================
# QSPS backup image (RON-243, TOR R166)
# ==========================================================
# Build from the REPOSITORY ROOT so the setup files can be baked in:
#   docker build -f ops/backup/Dockerfile -t qsps-backup:<tag> .
# ops/backup/Dockerfile.dockerignore (BuildKit) replaces the root
# .dockerignore for this build and lets in only the allow-listed setup
# files: no .env, no keys, no node_modules.
#
# PG_MAJOR must be >= the database server's major version: pg_dump refuses
# to dump a newer server. 17 dumps any server from 9.2 to 17.
# ==========================================================
ARG PG_MAJOR=17

# ---- stage 1: collect the setup files (compose, nginx, env templates, migrations)
FROM alpine:3.22 AS setup
RUN apk add --no-cache bash
COPY . /src
RUN bash /src/ops/backup/stage-setup.sh /src /setup

# ---- stage 2: the runtime
FROM postgres:${PG_MAJOR}-alpine
# pg_dump / pg_restore / psql come from the base image.
# age + gnupg: public-key encryption. rclone: off-host destinations and S3
# uploads. coreutils/findutils: sort -z, sha256sum -c. tini: signal handling.
RUN apk add --no-cache bash coreutils findutils curl gzip tar age gnupg rclone tini \
	&& addgroup -S -g 10001 qspsbackup \
	&& adduser -S -D -H -u 10001 -G qspsbackup qspsbackup \
	&& mkdir -p /var/lib/qsps-backup /run/qsps-backup \
	&& chown qspsbackup:qspsbackup /var/lib/qsps-backup \
	&& chmod 700 /var/lib/qsps-backup

WORKDIR /opt/qsps-backup
COPY ops/backup/lib.sh ops/backup/backup.sh ops/backup/restore.sh ops/backup/verify-restore.sh \
	ops/backup/entrypoint.sh ops/backup/post-restore.sql ./
COPY --from=setup /setup ./setup
RUN chmod 755 ./*.sh

ENV BACKUP_STATE_DIR=/var/lib/qsps-backup \
	BACKUP_WORK_DIR=/var/lib/qsps-backup/work \
	BACKUP_SETUP_DIR=/opt/qsps-backup/setup \
	BACKUP_RECIPIENTS_FILE=/run/qsps-backup/recipients \
	RCLONE_CONFIG=/run/qsps-backup/rclone.conf \
	HOME=/var/lib/qsps-backup

USER qspsbackup
VOLUME ["/var/lib/qsps-backup"]
HEALTHCHECK --interval=5m --timeout=10s --start-period=1m \
	CMD ["/opt/qsps-backup/entrypoint.sh", "healthcheck"]
ENTRYPOINT ["/sbin/tini", "--", "/opt/qsps-backup/entrypoint.sh"]
CMD ["schedule"]
