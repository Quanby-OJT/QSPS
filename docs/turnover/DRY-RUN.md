# Turnover dry run to a clean environment (RON-245)

Rehearse a turnover end to end before the real one: build the archive the way
the app does, open it as BOQ would, and restore it into an empty database.
Run it on staging or a local copy, never against production data you are not
allowed to copy.

## 1. Build and check the archive

From a clone of the repository with dependencies installed and a backend
`.env` pointing at the database to export:

    scripts/turnover/build-source-bundle.sh HEAD /tmp/qsps-release
    TURNOVER_SOURCE_DIR=/tmp/qsps-release \
      pnpm --filter @repo/backend turnover:dry-run /tmp/qsps-turnover

`turnover:dry-run` (`apps/backend/src/scripts/turnover-dry-run.ts`):

1. requests an export as the first Super Admin (`--email <address>` to pick
   one); audited as `turnover.request`;
2. waits for the background job (`turnover.ready`);
3. downloads it as the requester (`turnover.download`);
4. decrypts it and checks every file against `manifest.json`;
5. prints each part's status; exit code 0 only when every file matches.

Without `TURNOVER_EXPORT_KEY` it uses a throwaway key for this run only. With
a real key set, open the downloaded file again the way BOQ will:

    TURNOVER_EXPORT_KEY=<key> pnpm --filter @repo/backend turnover:decrypt \
      /tmp/qsps-turnover/qsps-turnover-<id>.qsps-turnover /tmp/qsps-turnover/check.zip

Expected output (numbers vary):

    Checked 128 files against manifest.json (format 2, created ...)
      database     included  63 files, 6240360 bytes - 57 tables: schema, data, CSV and migration history
      openapi      included  1 files, 1456762 bytes
      config       included  6 files, 27909 bytes - config.env and the release's env templates, secrets redacted
      storedFiles  included  4 files, 3250005 bytes
      source       included  3 files, 10577480 bytes - Release folder included.
      docs         included  50 files, 439010 bytes
    All files match and every part is included.

Without `TURNOVER_SOURCE_DIR` the same run completes but prints `source` and
`docs` as `missing`, with the reason: that is the check that the gap is never
silent.

## 2. Restore into a clean environment

Unzip `check.zip` into a new folder, then:

    createdb qsps_turnover_check
    psql -d qsps_turnover_check -c "CREATE ROLE qsps_archiver NOLOGIN;"   # once per server
    psql -d qsps_turnover_check -v ON_ERROR_STOP=1 -f database/01-schema.sql
    psql -d qsps_turnover_check -v ON_ERROR_STOP=1 -f database/02-data.sql
    psql -d qsps_turnover_check -v ON_ERROR_STOP=1 -f database/03-constraints.sql

Check a few row counts against `manifest.json` "tables", for example
`SELECT count(*) FROM users;`.

Source and config:

    git clone source/qsps-<version>.bundle qsps
    git -C qsps checkout <commit from source/SOURCE.json>
    cp config/templates/apps/backend/.env.example qsps/apps/backend/.env   # then fill in secrets

Stored files: copy `files/*` into the new backend's `STORAGE_LOCAL_DIR` (or
the bucket) keeping the paths; then open a booking with an uploaded document
in the restored app and confirm the file opens.

Drop the check database when done (`dropdb qsps_turnover_check`).

## Last recorded run

2026-12-06, worktree `wt/j-turnover-bundle` on a freshly migrated and seeded
database (seed + demo seed), local storage with sample stored files in every
exported folder plus one pending upload, release folder from `HEAD`:
export ready in 2 to 4 s, 14.3 MB encrypted, 128 files, every part
**Included**, `turnover:decrypt` "All files match", the pending upload left
out, no `.env` file and no unredacted secret-looking value in `config.env` or
the templates. The same run without `TURNOVER_SOURCE_DIR` marked `source` and
`docs` **missing** with the reason. Audit entries `turnover.request`,
`turnover.ready` and `turnover.download` were written for each export.
The archive was then restored into a newly created empty database with the
three `psql` files: no errors, all 57 tables' row counts equal to
`manifest.json`, and `pnpm audit:verify` reported the audit chain OK (2951
entries). The git bundle cloned and checked out the release commit.
