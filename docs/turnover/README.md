# Turnover to BOQ (MIG-6, RON-245)

TOR X, XVII and XXII.12: on BOQ's written request, hand over the source code,
database backup, API documentation, system documentation, configuration and
stored files within five working days, in a format BOQ approves, with no
restriction. One encrypted archive now carries all of them.

* The day-by-day process and sign-off: [CHECKLIST.md](CHECKLIST.md).
* Rehearsing it on a clean environment: [DRY-RUN.md](DRY-RUN.md).

## 1. Before the request

* [ ] BOQ supplies the encryption key: 32 random bytes in base64
      (`openssl rand -base64 32`). BOQ keeps it; it is never sent with the archive.
* [ ] Set it on the production backend as `TURNOVER_EXPORT_KEY` and restart.
* [ ] Build the release folder for the release in production (section 3) and
      set `TURNOVER_SOURCE_DIR` to it.
* [ ] Check the backend has free disk space in `TURNOVER_WORK_DIR` (default:
      the OS temp folder) of about the database + stored files + source size.
* [ ] Confirm who at BOQ receives the archive.

## 2. Build the archive

1. Sign in as a Super Admin. Only Super Admin holds `migration.exports:create`;
   every turnover route checks it, and a refused attempt is audited.
2. Administration > **Turnover export** > **Build turnover archive**.
3. Wait for **Ready**. If the screen shows **This archive is not a complete
   turnover**, fix what each line says (usually `TURNOVER_SOURCE_DIR`) and
   build a new one.
4. **Download**. Only the requester can download it, for 7 days; every
   download is audited. After 7 days the file is deleted.

Audit entries (domain `migration`, target `turnover_export`):
`turnover.request`, `turnover.ready` (size, checksum, each part's status),
`turnover.failed`, `turnover.download` (also `denied` for anyone else),
`turnover.expire`.

The archive (`qsps-turnover-<id>.qsps-turnover`) is a ZIP (ZIP64) encrypted
with AES-256-GCM in 1 MiB authenticated chunks (format `QSPSTRN2`, see
`apps/backend/src/modules/v1/migration/turnover-crypto.ts`). It is built and
downloaded as a stream, so its size is limited by disk, not memory. It holds:

| Path | Part | What |
| -- | -- | -- |
| `database/01-schema.sql` | database | types, sequences, functions, tables |
| `database/02-data.sql` | database | every table's rows as `COPY` blocks |
| `database/03-constraints.sql` | database | keys, indexes, triggers, sequence values |
| `csv/<table>.csv` | database | every table as CSV |
| `staging/locations.csv`, `staging/services.csv` | database | the legacy import layout (`docs/migration/`) |
| `migrations.json` | database | the Drizzle migration history |
| `openapi/<version>.json` | openapi | the API specification |
| `config.env` | config | every setting by name, secrets redacted |
| `config/templates/**/.env.example` | config | the release's env templates, secret-looking values redacted |
| `files/<storage key>` | storedFiles | every stored file: form uploads, announcement media, deposit slips, OPS-4 archive files |
| `source/qsps-<version>.bundle` | source | the release ref with its full git history |
| `source/qsps-<version>.tar.gz` | source | the source at the release commit, plain files |
| `source/SOURCE.json` | source | ref, commit, version and sha256 of both |
| `docs/**` | docs | the system documentation at the release commit |
| `manifest.json` | | every file with its size and sha256, rows per table, each part's status |
| `README.txt` | | restore steps |

`manifest.json` has a `components` list, one entry per part, with
`status` `included`, `partial` or `missing` and a note saying why and what to
do. A missing part also leaves `source/MISSING.txt` or `docs/MISSING.txt` in
the archive, so the gap cannot be overlooked.

Stored files: the export reads the storage folders listed in
`STORED_FILE_PREFIXES` (`turnover-rules.ts`). It leaves out
`form-uploads/pending/` (uploads no record points to; cleaned up daily) and
`turnover/` (earlier archives). A new kind of stored file must add its folder
there. Files are streamed one at a time; nothing is buffered whole.

Configuration: real `.env` files are never read. `config.env` is the running
configuration with every secret-looking value (`SECRET`, `PASSWORD`, `PASS`,
`TOKEN`, `KEY`, `DSN`, `CREDENTIAL`, `PRIVATE`, database and Redis URLs, any
URL with a password) replaced by `<redacted>`. The templates come from the
release folder, which only ever holds tracked `.env.example` files.

## 3. Source code and system docs: the release folder

The running server has no `.git` and no `docs/`, so the source is prepared at
release time from a clone of the repository:

    scripts/turnover/build-source-bundle.sh <tag|branch|HEAD> <out folder>

For example `scripts/turnover/build-source-bundle.sh v1.4.0 /srv/qsps/turnover-source`.
It writes:

* `qsps-<version>.bundle`: `git bundle` of the ref with full history, checked
  with `git bundle verify`;
* `qsps-<version>.tar.gz`: `git archive` of the commit;
* `docs/`: the documentation at that commit;
* `config/`: every tracked `.env.example` at that commit;
* `SOURCE.json`: ref, commit, version, time, sizes and sha256s.

It reads only tracked files and refuses a ref that tracks a real `.env` file.
Give a tag (preferred), a branch or `HEAD`; a bare commit id is refused
because `git bundle` needs a ref, so tag the commit first.

Put the folder on the backend host and mount it read-only into the backend
container, then set `TURNOVER_SOURCE_DIR` to its path inside the container and
restart. Rebuild it at each release so it matches what is deployed.

With `docker-compose.production.yml`:

| Setting (host env / SSM payload) | Value |
| -- | -- |
| `TURNOVER_SOURCE_HOST_DIR` | the host folder, e.g. `/srv/qsps/turnover-source`; mounted read-only at `/app/turnover-source` |
| `TURNOVER_SOURCE_DIR` | `/app/turnover-source` (the path inside the container) |
| `TURNOVER_WORK_DIR` | optional; a folder with room for the archive (default: the container's temp folder) |

With `TURNOVER_SOURCE_HOST_DIR` unset, compose mounts an empty named volume
(`turnover-source`), so the backend still starts on a host without the
folder. `TURNOVER_SOURCE_DIR` and `TURNOVER_WORK_DIR` are passed by name only:
set them or leave them out, never as an empty `NAME=` (the backend rejects
empty values). The production workflow forwards all three from GitHub
repository variables of the same name, only when they are set. On the Auto
Scaling group the folder must exist on every instance (put it in place in
the boot step, e.g. copied from S3); otherwise an export that runs on an
instance without it marks the source missing.

When `TURNOVER_SOURCE_DIR` is unset, points nowhere or has no bundle, the export
still completes but marks `source` and `docs` as **missing** with the reason;
it never skips them silently.

## 4. Open and check it (BOQ)

    TURNOVER_EXPORT_KEY=<key> pnpm --filter @repo/backend turnover:decrypt <file.qsps-turnover> <out.zip>

(PowerShell: set `$env:TURNOVER_EXPORT_KEY="<key>"` first; use full paths.)
The script opens both archive formats, refuses a wrong key, a changed, cut-off
or extended file (no ZIP is left behind), then checks every file in the ZIP
against `manifest.json` (size, sha256 and CRC) and prints each part's status.
It exits 1 if anything does not match. `--no-verify` skips the check.

Any unzip tool that reads ZIP64 opens the result; it was checked with
Info-ZIP `unzip -t`, `tar -xf` on Windows 10+ and Python's `zipfile`. 7-Zip
also reads ZIP64.

## 5. Restore

Database, into an empty PostgreSQL database:

    psql "<url>" -v ON_ERROR_STOP=1 -f database/01-schema.sql
    psql "<url>" -v ON_ERROR_STOP=1 -f database/02-data.sql
    psql "<url>" -v ON_ERROR_STOP=1 -f database/03-constraints.sql

The audit trigger refers to the role `qsps_archiver` (OPS-4): create it
(`CREATE ROLE qsps_archiver NOLOGIN;`) and grant it to the application user, or
re-run the OPS-4 migration. Then `pnpm audit:verify` checks the audit chain.

Stored files: copy `files/` to the new storage. The path after `files/` is
the storage key the database refers to, so for local storage copy it under
`STORAGE_LOCAL_DIR`, for S3 upload it to the bucket with the same keys
(`aws s3 cp files/ s3://<bucket>/ --recursive`).

Source: `git clone source/qsps-<version>.bundle qsps`, then
`git checkout <commit from SOURCE.json>`; or unpack the `.tar.gz`. Push the
clone to BOQ's own Git host to keep the history.

Configuration: copy each `config/templates/**/.env.example` to `.env` next to
it in the source tree and fill in BOQ's own secrets; `config.env` shows the
non-secret values production used.

To move reference data into a fresh QSPS instead, upload `staging/*.csv` on
Administration > Data import; the reconciliation report shows the same counts.

## 6. Hand over with the archive

* [ ] **Secrets** (database, auth, payment, SMS, SMTP, storage) are not in the
      archive. Hand them over separately through BOQ's secure channel, then rotate.
* [ ] **Repository access** (optional, in addition to the bundle): transfer the
      GitHub repository to BOQ's organisation or add BOQ's accounts as owners.
* [ ] **API documentation**: `openapi/*.json` in the archive, and the live docs
      at `/api/v1/docs` where enabled.
* [ ] Record the hand-over date, archive id and checksum, the
      `turnover-decrypt` output, and BOQ's acknowledgement ([CHECKLIST.md](CHECKLIST.md)).

Out of scope here (non-code): cloud accounts, domains and DNS, which are
transferred under the hosting agreement.
