# Legacy migration tools (MIG-5)

Scripts that run **outside the application** to move the legacy system's data
into QSPS through the staging format in `docs/migration/README.md`:

1. **extract**: reads a restored copy of the legacy database and writes the
   staging files (users, code mappings, bookings, payments, documents).
2. **rehearse**: uploads those files to a local or staging QSPS in load order,
   saves each reconciliation report, checks the pass threshold, records the run
   time, and writes a sign-off sheet for BOQ.
3. **check-qr**: checks that the legacy QR codes BOQ samples verify in QSPS.
4. **purge**: deletes everything derived from the dump after sign-off.

The cutover itself follows `docs/migration/CUTOVER-RUNBOOK.md`.

> **Status:** the real legacy schema and dump have not been handed over (PRD
> decision B3). Everything here runs against the **made-up** legacy database in
> `fixtures/legacy-sample.sql`, dry-run only (Sir Sean, 1 Dec 2026). When the
> dump arrives, only `src/legacy-schema.ts` and `config/code-map.json` change.

## Personal data

The dump and everything derived from it are personal data.

- Restore the dump on an encrypted disk, on this machine or a restore host you
  list in `LEGACY_ALLOWED_HOSTS`. The scripts refuse any other host, and any
  database whose name starts with `qsps` or `postgres`.
- Output goes to `out/` and dumps go in `dumps/`; both are git-ignored.
- The scripts never select a password column and print counts only.
- QSPS audits every upload and commit under the signed-in user.
- After BOQ signs off: `pnpm --filter @repo/legacy-migration purge -- --yes`,
  then drop the restored database (runbook, "After sign-off").

## Try it with the made-up legacy database

Needs a local PostgreSQL (DBngin) and, for the rehearsal, QSPS running locally
(`pnpm dev`) on a local database, never Supabase.

```powershell
cd tools/legacy-migration
Copy-Item config/code-map.sample.json config/code-map.json
$env:LEGACY_DATABASE_URL = "postgres://postgres@localhost:5432/legacy_sample"
pnpm load-fixture
pnpm extract
```

`extract` writes `out/<run>/staging/*.csv`, `unmapped.csv` (records left out,
with the reason) and `manifest.json` (counts, sha256, run time).

### Rehearse (dry-run)

Sign in to QSPS as a user with `migration.imports:manage`. Copy the `Cookie`
header of any API request from the browser's Network tab, then:

```powershell
$env:QSPS_API_URL = "http://localhost:3000/api/v1"
$env:QSPS_COOKIE = "<the cookie header>"
pnpm rehearse
```

It rehearses the latest run (or `-- --run out/<run>`) and writes
`reports/*.csv`, `rehearsal.json` and `rehearsal.md` (results, run time and the
BOQ sign-off sheet) into the run folder. The default threshold is 98% of each
file's records (`-- --threshold 0.99` to change it, once BOQ agrees one).

In a dry-run each file is checked against what QSPS already holds, so bookings,
payments and documents whose clients, bookings or code mappings were never
committed show as invalid. That is expected. A full measure needs a commit
rehearsal on a disposable **staging copy**:
`pnpm rehearse -- --commit --staging-copy`. The script refuses `--commit`
without `--staging-copy`, and any QSPS that is not local or a staging host.

### QR samples

Put the scanned contents of BOQ's sample codes in a text file, one per line,
then:

```powershell
pnpm check-qr -- samples.txt
```

It calls the public lookup and exits non-zero when any sample does not verify.

## When the real dump arrives

1. Restore it (read-only user if possible) into `legacy_restore` on this machine.
2. Rewrite the queries in `src/legacy-schema.ts` against the real tables. Keep
   the column aliases; add any new status or type values to
   `LEGACY_VALUE_MAPS` (a missing value is reported, never guessed).
3. Fill `config/code-map.json` with BOQ: each legacy office and service code and
   the QSPS code it means.
4. Confirm what the old QR codes carry (an id, a number, a URL). Set the
   documents' `legacy_id` to match in `legacy-schema.ts`, and add the matching
   `LegacyQrResolver` in `apps/backend/src/modules/v1/certificates/` in place
   of the generic one from MIG-4.
5. Run `pnpm test` here, then extract, rehearse and check-qr, and follow the runbook.
