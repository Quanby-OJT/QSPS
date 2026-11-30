# Turnover to BOQ (MIG-6)

TOR X, XVII and XXII.12: on BOQ's written request, hand over the source code,
database backup, API documentation, system documentation and configuration
within five working days, in a format BOQ approves, with no restriction.

## 1. Before the request

* [ ] BOQ supplies the encryption key: 32 random bytes in base64
      (`openssl rand -base64 32`). BOQ keeps it; it is never sent with the archive.
* [ ] Set it on the production backend as `TURNOVER_EXPORT_KEY` and restart.
* [ ] Confirm who at BOQ receives the archive and the repository.

## 2. Build the archive

1. Sign in as a Super Admin (only Super Admin holds `migration.exports:create`).
2. Administration > **Turnover export** > **Build turnover archive**.
3. Wait for **Ready**, then **Download**. Only the requester can download it, for
   7 days; every download is audited. After 7 days the file is deleted.

The archive (`qsps-turnover-<id>.qsps-turnover`) is a ZIP encrypted with
AES-256-GCM. It holds:

| Path | What |
| -- | -- |
| `database/01-schema.sql` | types, sequences, functions, tables |
| `database/02-data.sql` | every table's rows as `COPY` blocks |
| `database/03-constraints.sql` | keys, indexes, triggers, sequence values |
| `csv/<table>.csv` | every table as CSV |
| `staging/locations.csv`, `staging/services.csv` | the legacy import layout (`docs/migration/`) |
| `openapi/<version>.json` | the API specification |
| `migrations.json` | the Drizzle migration history |
| `config.env` | every setting by name, secrets redacted |
| `manifest.json` | every file with its size and sha256, rows per table |
| `README.txt` | restore steps |

## 3. Open and check it (BOQ)

    TURNOVER_EXPORT_KEY=<key> pnpm --filter @repo/backend turnover:decrypt <file.qsps-turnover> <out.zip>

(PowerShell: set `$env:TURNOVER_EXPORT_KEY="<key>"` first; use full paths.) A
wrong key or a changed file is refused. Unzip, then compare each file's sha256
with `manifest.json`.

## 4. Restore into an empty PostgreSQL database

    psql "<url>" -v ON_ERROR_STOP=1 -f database/01-schema.sql
    psql "<url>" -v ON_ERROR_STOP=1 -f database/02-data.sql
    psql "<url>" -v ON_ERROR_STOP=1 -f database/03-constraints.sql

The audit trigger refers to the role `qsps_archiver` (OPS-4): create it
(`CREATE ROLE qsps_archiver NOLOGIN;`) and grant it to the application user, or
re-run the OPS-4 migration. Then `pnpm audit:verify` checks the audit chain.

To move reference data into a fresh QSPS instead, upload `staging/*.csv` on
Administration > Data import; the reconciliation report shows the same counts.

## 5. Hand over with the archive

* [ ] **Source code**: transfer the GitHub repository to BOQ's organisation, or
      add BOQ's accounts as owners, and confirm they can clone it.
* [ ] **System documentation**: `docs/` in the repository (PRD, DOMAIN-MODEL,
      TICKETS, CRITICAL-JOURNEYS, migration, turnover, operations guides).
* [ ] **API documentation**: `openapi/*.json` in the archive, and the live docs
      at `/api/v1/docs` where enabled.
* [ ] **Configuration**: `config.env` in the archive and `apps/*/.env.example`.
      Secrets (database, auth, payment, SMS, SMTP, storage) are handed over
      separately through BOQ's secure channel, then rotated.
* [ ] **Stored files**: uploads, announcement media and OPS-4 archive files live
      in the storage bucket, not in this archive. Copy the bucket or hand over
      its access.
* [ ] Record the hand-over date, archive id and checksum, and BOQ's acknowledgement.

Out of scope here (non-code): cloud accounts, domains and DNS, which are
transferred under the hosting agreement.