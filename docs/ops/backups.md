# Scheduled backups and restore (RON-243, TOR R166, supports R177)

QSPS takes an automatic, encrypted backup every day. Each backup is one file
that holds everything needed to rebuild the system on a clean host:

| In the archive | What |
| -- | -- |
| `db/database.dump` | `pg_dump` custom format: every table, schema and data, sequences, functions, triggers |
| `db/toc.txt` | the dump's table of contents (`pg_restore --list`), proof the dump is readable |
| `db/roles.sql` | role definitions without passwords, when the server allows it (best effort) |
| `files/` | uploaded files: questionnaire uploads, announcement media, OPS-4 archive files (the backend's storage) |
| `setup/repo/` | installation and setup files: compose files, nginx config, Dockerfiles, `.env.example` templates, Drizzle migrations, this tooling and this runbook |
| `setup/host/` | optional: allow-listed config files from the live host (`BACKUP_HOST_SETUP_DIR`) |
| `manifest.json` | when, where from, image tag, server version, counts |
| `MANIFEST.sha256` | sha256 of every file in the archive |

No secret is ever put in an archive: setup files are env **templates** only,
and the backup refuses to run if a `.env`, `.pem`, `.key` or `.p12` gets into
`setup/`. Secrets are restored from the secret store (SSM), not from backups.

The on-demand turnover export (`docs/turnover/README.md`) is a separate,
BOQ-requested hand-over. It does not replace these backups.

Code: `ops/backup/`. Compose service: `backup` in `docker-compose.production.yml`.

## 1. How it works

1. The `backup` container wakes at each time in `BACKUP_TIMES_UTC` (default
   `18:00` UTC = 02:00 Asia/Manila). No cron, no manual step.
2. `pg_dump` dumps the database; `pg_restore --list` reads the dump back. An
   empty dump is a failure.
3. Uploaded files are copied from `BACKUP_FILES_SOURCE` (the S3 bucket via
   rclone, or a directory).
4. The setup files baked into the image are added, then the manifest.
5. Everything is tarred, gzipped and **encrypted to a public key** (`age`
   by default, or GPG). Only the matching private key can open it, and that
   key is never on the backup host.
6. The archive and a `.sha256` sidecar are uploaded to `BACKUP_DEST`
   (off-host: another bucket/account, or SFTP to a BOQ server).
7. Retention deletes old archives at the destination (section 4).
8. The staging directory (it held the plaintext dump) is deleted, whether
   the run succeeded or failed.

Archive name: `qsps-backup-<YYYYMMDDTHHMMSSZ>.tar.gz.age` (or `.gpg`).

## 2. Settings

Set on the host that runs the `backup` service (compose interpolation, see
the root `.env.example`). Nothing here is a secret except the database URL.

| Variable | Default | Meaning |
| -- | -- | -- |
| `COMPOSE_PROFILES` | (unset) | must include `backup` on the ONE host that runs backups |
| `BACKUP_DATABASE_URL` | `DATABASE_URL` | database to dump. Prefer a read-only login (below) |
| `BACKUP_DEST` | **required** | off-host destination: rclone remote (`dest:qsps-backups/production`) or a directory |
| `BACKUP_FILES_SOURCE` | `/source/storage` (compose) | uploads: see "Where uploads live" below. `none` skips them (warns every run) |
| `BACKUP_ENCRYPTION` | `age` | `age` or `gpg` |
| `BACKUP_CONFIG_DIR` | `/etc/qsps-backup` | host dir mounted read-only at `/run/qsps-backup`: `recipients` + `rclone.conf` |
| `BACKUP_TIMES_UTC` | `18:00` | comma list of `HH:MM` UTC times per day (more times = smaller RPO) |
| `BACKUP_KEEP_DAILY` | `30` | days with a kept backup |
| `BACKUP_KEEP_MONTHLY` | `12` | months with a kept backup (newest of each month) |
| `BACKUP_MAX_AGE_HOURS` | `26` | health check turns unhealthy when the last success is older |
| `BACKUP_ALERT_WEBHOOK_URL` | (unset) | POSTed JSON on every failure (Slack/Chat/Teams-compatible `text`) |
| `BACKUP_HEARTBEAT_URL` | (unset) | GET on every success; a dead man's switch (healthchecks.io, Cronitor, ...) |
| `BACKUP_HOST_LABEL` | `production` | name shown in alerts and the manifest |
| `ECR_REPOSITORY_BACKUP` | `qsps-backup` | image repository; tag `BACKUP_IMAGE_TAG`, else `IMAGE_TAG` |

Inside the image, also: `BACKUP_RECIPIENTS_FILE` (`/run/qsps-backup/recipients`),
`RCLONE_CONFIG` (`/run/qsps-backup/rclone.conf`), `BACKUP_WORK_DIR`,
`BACKUP_STATE_DIR` (`/var/lib/qsps-backup`), `BACKUP_HOST_SETUP_DIR`,
`BACKUP_RUN_ON_START` (`false`).

### Where uploads live, and what BACKUP_FILES_SOURCE must be

The backend keeps private uploads (questionnaire files, announcement media,
OPS-4 archive files) where `STORAGE_DRIVER` says. `docker-compose.production.yml`
passes the setting through from the host env:

| Backend storage | Backend settings | `BACKUP_FILES_SOURCE` |
| -- | -- | -- |
| S3 bucket (**use this on the Auto Scaling group**) | `STORAGE_DRIVER=s3`, `S3_BUCKET`, `S3_REGION` (on EC2 no access keys: the instance role is used) | `uploads:<S3_BUCKET>`, with an `[uploads]` remote in `rclone.conf` |
| Named volume (default) | `STORAGE_DRIVER` unset or `local`; files in `/app/storage` = volume `backend-storage` | unset: the compose default `/source/storage` is the same volume, mounted read-only |
| Host directory (self-managed single host) | `STORAGE_DRIVER=local` and `BACKEND_STORAGE_DIR=/srv/qsps/uploads` (`chown 1001:1001`, the backend's `nodejs` user) | unset: `/source/storage` is then that directory, read-only |

Local storage (volume or `/srv/qsps/uploads`, the layout described in
`docs/ops/encryption-at-rest.md` for a self-managed host) is correct only
when one host serves the backend: instances in an Auto Scaling group do not
share it, and a replaced instance starts with an empty volume. Before these
settings existed, production wrote uploads inside the container and lost
them on every deploy.

If a run finds no files it logs `backup.files_empty`: on a busy system that
means `BACKUP_FILES_SOURCE` does not match `STORAGE_DRIVER`.

### Read-only database login (recommended)

```sql
CREATE ROLE qsps_backup LOGIN PASSWORD '<from the secret store>';
GRANT pg_read_all_data TO qsps_backup;  -- PostgreSQL 14+, works on RDS
GRANT CONNECT ON DATABASE <db> TO qsps_backup;
```

Then `BACKUP_DATABASE_URL=postgres://qsps_backup:<pw>@<host>:5432/<db>?sslmode=require`.

## 3. Keys: who holds what

The archive is encrypted to one or more **public** keys. The host only ever
has public keys. A copy of the host, or of the backup bucket, or both
together, cannot be read without a private key held elsewhere.

Generate once, on an offline or trusted workstation, never on the server:

```sh
# age (default)
age-keygen -o qsps-backup-2026.key       # prints "Public key: age1..."
# gpg (alternative)
gpg --quick-gen-key "QSPS backup 2026" ed25519 encr 2y
gpg --armor --export "QSPS backup 2026" > recipients
```

* **Private key** (`qsps-backup-2026.key` / the GPG secret key): store in the
  agreed custody (BOQ decides): e.g. a password manager vault plus a sealed
  paper/USB copy in BOQ's safe. Two people should be able to reach it. It is
  needed only to restore. Never copy it to the server, the backup bucket or
  the repository; `backup.sh` refuses to run if the recipients file contains
  a private key.
* **Public key**: write the `age1...` line (or the armored GPG public key) to
  `/etc/qsps-backup/recipients` on the backup host (`chmod 644`). List a
  second recipient (BOQ escrow key) on another line so either key can open
  an archive.
* **Rotation**: add the new public key, keep the old private key until every
  archive made with it has aged out of retention (12 months by default).

See also `docs/ops/encryption-at-rest.md` (RON-246) for encryption at rest
across the system.

## 4. Retention

After each successful upload, archives at `BACKUP_DEST` are pruned:

* keep the newest archive of each of the newest `BACKUP_KEEP_DAILY` days;
* keep the newest archive of each of the newest `BACKUP_KEEP_MONTHLY` months;
* always keep the newest archive;
* never touch a file whose name is not a QSPS archive.

Defaults: 30 daily + 12 monthly, so about 40 archives. Tested in
`ops/backup/test/lib.test.sh`. If the destination enforces retention itself
(S3 lifecycle rule, Object Lock), raise the counts and remove
`s3:DeleteObject` from the backup role.

## 5. Deploy on the server (one time)

1. Build and push the image (from the repository root, BuildKit):
   ```sh
   docker build -f ops/backup/Dockerfile -t "$ECR_REGISTRY/qsps-backup:$IMAGE_TAG" .
   docker push "$ECR_REGISTRY/qsps-backup:$IMAGE_TAG"
   ```
   `PG_MAJOR` (build arg, default 17) must be at least the server's major
   version.
2. Create the destination (bucket in another account/region, with SSE and
   versioning) and an IAM policy for the backup host's role: Put/Get/List/
   Delete on the backup bucket, Get/List on the uploads bucket.
3. On the ONE host that runs backups:
   ```sh
   sudo install -d -m 755 /etc/qsps-backup
   sudo cp recipients /etc/qsps-backup/recipients          # public key(s) only
   sudo cp rclone.conf /etc/qsps-backup/rclone.conf        # from ops/backup/rclone.conf.example
   sudo chmod 644 /etc/qsps-backup/*
   ```
4. Add to that host's compose environment: `COMPOSE_PROFILES=backup`,
   `BACKUP_DEST`, the alert/heartbeat URLs, and `BACKUP_FILES_SOURCE` when
   uploads are in S3 (see "Where uploads live"). With local storage the
   backup must run on the same host as the backend, since it reads the volume.
5. `docker compose --profile backup up -d backup`, then run one backup now
   and check it:
   ```sh
   docker compose --profile backup run --rm backup backup
   docker logs production-backup | tail
   ```
6. Do the restore drill (section 7) once before relying on it.

Production runs in an Auto Scaling group whose instances are replaced on
every deploy. Choose a host that stays (a small dedicated instance is the
cleanest), or accept that the health check state resets when the instance
is replaced: the external heartbeat (`BACKUP_HEARTBEAT_URL`) still catches
missed backups.

The systemd units in `ops/backup/systemd/` are an alternative scheduler
(one-shot container on a timer) for a host that should not run an always-on
container.

## 6. Monitoring and alerts (AC5)

Every line the backup writes is one JSON object on stderr, so it lands in
`docker logs` and any log driver (CloudWatch, journald):

```json
{"ts":"2026-12-06T18:00:41Z","level":"error","service":"qsps-backup","event":"backup.failed","msg":"Backup failed at step 'upload' (exit 1). ...","step":"upload","exit_code":"1","environment":"production"}
```

A failure does all of these:

* exits non-zero (one-shot / systemd runs show as failed);
* logs `"event":"backup.failed"` with the failing `step`
  (`config`, `database`, `files`, `setup`, `manifest`, `encrypt`, `upload`,
  `retention`);
* writes `/var/lib/qsps-backup/last-status.json` with `"status":"failed"`,
  which turns the container health check **unhealthy**;
* POSTs to `BACKUP_ALERT_WEBHOOK_URL` when set.

A backup that silently never runs is caught by `BACKUP_HEARTBEAT_URL` (the
monitor alerts when pings stop) and by the health check after
`BACKUP_MAX_AGE_HOURS`.

Suggested CloudWatch metric filter: `{ $.service = "qsps-backup" && $.level = "error" }`
with an alarm on count >= 1.

## 7. Restore (to a clean host)

Do this on the restore machine, which holds the private key. Tools: bash,
`age` or `gpg`, `pg_restore`/`psql` of the same major version or newer,
`rclone` for remote destinations. The backup image has all of them:
`docker run --rm -it -v <dir>:/work --entrypoint bash <image>`.

1. **Pick an archive.** `rclone lsf dest:qsps-backups/production` (or `ls`).
2. **Provision the host**: install Docker, take `setup/repo/docker-compose.production.yml`
   and the `.env.example` templates from the archive (step 3 extracts them),
   and restore the secrets from the secret store (SSM) into the env payload.
3. **Create an empty database** on the new server (`CREATE DATABASE qsps;`).
4. **Restore and verify** in one command:
   ```sh
   ops/backup/restore.sh \
     --archive qsps-backup-20261206T180000Z.tar.gz.age \
     --from dest:qsps-backups/production \
     --identity /secure/qsps-backup-2026.key \
     --database-url "postgres://<owner>@<new-host>:5432/qsps" \
     --files-target uploads-new:<new-bucket> \
     --out /secure/restore-work \
     --verify
   ```
   What it does: checks the sidecar sha256, decrypts, checks every file
   against `MANIFEST.sha256`, refuses a non-empty database, runs
   `pg_restore --no-owner --no-acl --exit-on-error`, re-creates the
   `qsps_archiver` role and grants (`ops/backup/post-restore.sql`, the OPS-4
   audit archiving role), copies the files, then runs `verify-restore.sh`:
   every table's row count must equal the dump's, the Drizzle migration
   history must be present, and restored files (when restored to a
   directory) must match byte for byte.
5. **Point the app at it**: set `DATABASE_URL` and the storage settings
   (`STORAGE_DRIVER=s3`, `S3_BUCKET`, ...) to the restored targets, start the
   stack. The restored `drizzle.__drizzle_migrations` already lists every
   applied migration, so `pnpm db:migrate` on the same code applies nothing,
   and on newer code applies only the newer migrations.
6. **Prove the app works on the restored data**:
   ```sh
   ops/backup/verify-restore.sh --content /secure/restore-work/content \
     --database-url "postgres://..." --app-url http://127.0.0.1:3000
   pnpm audit:verify    # OPS-4 audit chain, with DATABASE_URL set to the restored DB
   ```
   then sign in and open a few records, an uploaded questionnaire file and
   an announcement image.
7. **Delete** `/secure/restore-work`: it holds plaintext data.

Restoring only one piece:

* database only: leave out `--files-target`;
* files only: leave out `--database-url`;
* just look inside: leave out both; the extracted content is in `--out`.

Roles: `db/roles.sql` lists the roles the source had (no passwords). Only
`qsps_archiver` matters to the app, and step 4 creates it. If the restoring
login lacks `CREATEROLE`, a database owner must run
`psql -f ops/backup/post-restore.sql` afterwards, otherwise audit archiving
stays off (the app still works).

## 8. Restore drill

Do a full restore to a scratch database at least every quarter and after
any change to this tooling, and record the date, archive name, duration
(RTO) and the `verify.passed` line. `ops/backup/test/roundtrip.test.sh` is
the automated version against two local databases:

```sh
QSPS_BACKUP_TEST_DB_URL=postgres://...source... \
QSPS_BACKUP_TEST_RESTORE_URL=postgres://...empty scratch db... \
bash ops/backup/test/roundtrip.test.sh
```

## 9. Decisions for BOQ

These are configuration, not code. Record the answers here when made.

| Decision | Default until decided |
| -- | -- |
| Backup destination (bucket in another AWS account/region, BOQ SFTP, ...) | none: `BACKUP_DEST` must be set |
| Retention | 30 daily, 12 monthly |
| RPO (max data loss) | 24 h (one backup a day). Smaller RPO: more `BACKUP_TIMES_UTC`, or RDS point-in-time recovery alongside |
| RTO (max time to restore) | measure in the drill; expect database size / restore throughput + app start |
| Who holds the private key, and the escrow copy | to be decided; nothing works without it |
| Alert channel (webhook, heartbeat monitor) | none: set `BACKUP_ALERT_WEBHOOK_URL` and `BACKUP_HEARTBEAT_URL` |
