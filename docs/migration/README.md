# Legacy import staging format (MIG-1, MIG-2)

The legacy schema is not available yet (PRD decision B3), so QSPS imports from a
neutral staging format. MIG-5 maps the real legacy database to the files below.
These layouts are the contract between that mapping and the importer.

## How an import runs (Flow F)

1. **Upload** a staging file on Administration > Data import, choosing what it
   holds. This is a **dry-run**: every record is stored in `import_rows` and
   validated. Nothing is written to a live table.
2. **Read the report**: valid, invalid (with the reason) and duplicate counts,
   and each record's status.
3. **Commit**: the valid records are written through the owning service in the
   background, 200 per transaction, matched on `legacy_id`. A record whose
   `legacy_id` is already live is **skipped**, so a re-run never duplicates.
4. **Resume**: if a run stops, Resume continues with the records still valid.
5. **Reconciliation**: source, imported and skipped counts, the file's sha256
   and a checksum of the imported records, downloadable as CSV.

Every step needs `migration.imports:manage` and is audited.

## File rules

- **CSV** (`.csv`, UTF-8, comma-separated, RFC 4180 quoting) with a header row,
  or **JSON Lines** (`.jsonl` / `.ndjson`, one JSON object per line).
- Column names are case-insensitive; extra columns are kept in the stored
  record but ignored.
- At most 5 MB and 5,000 records per file. Blank lines are skipped.
- `legacy_id` is the record's id in the legacy system. It must be unique within
  a file and stable across re-runs.
- Flags accept `true`/`false`, `1`/`0`, `yes`/`no` (case ignored).
- A reference that cannot be resolved makes the record invalid. The importer
  never guesses.

## Locations (`entity = locations`)

| Column      | Required | Rule                                                                       |
| ----------- | -------- | -------------------------------------------------------------------------- |
| `legacy_id` | yes      | 1 to 100 characters                                                        |
| `code`      | yes      | 1 to 32 characters; stored uppercase; must not be used by another location |
| `name`      | yes      | 1 to 150 characters                                                        |
| `address`   | yes      | 1 to 500 characters                                                        |
| `region`    | yes      | 1 to 120 characters                                                        |
| `is_active` | no       | flag, default `true`                                                       |

Sample: `samples/locations.sample.csv`.

## Services (`entity = services`)

| Column              | Required | Rule                                                                      |
| ------------------- | -------- | ------------------------------------------------------------------------- |
| `legacy_id`         | yes      | 1 to 100 characters                                                       |
| `category_code`     | yes      | code of an existing Service Category (case ignored)                       |
| `code`              | yes      | 1 to 32 characters; stored uppercase; must not be used by another service |
| `name`              | yes      | 1 to 150 characters; unique within its category                           |
| `fee_centavos`      | yes      | whole number of centavos, 0 or more (PHP 150.00 = `15000`)                |
| `requires_approval` | no       | flag, default `false`                                                     |
| `is_active`         | no       | flag, default `true`                                                      |

Imported services issue no document (`document_type` null); an administrator
sets it on the Services screen. Sample: `samples/services.sample.jsonl`.

## Client accounts (`entity = users`)

Legacy **client** accounts only. Staff accounts are not imported: BOQ
administrators recreate them through User Management (ADM-1).

| Column           | Required               | Rule                                           |
| ---------------- | ---------------------- | ---------------------------------------------- |
| `legacy_id`      | yes                    | 1 to 100 characters                            |
| `name`           | yes                    | 1 to 150 characters                            |
| `email`          | one of email or mobile | a valid address; stored lowercase              |
| `email_verified` | no                     | flag, default `false`; kept only with an email |
| `mobile`         | one of email or mobile | at least 10 digits                             |
| `birth_date`     | no                     | a past date, `YYYY-MM-DD`                      |
| `gender`         | no                     | free text, up to 50 characters                 |
| `nationality`    | no                     | up to 100 characters                           |

- **No password is ever imported.** Any column whose name contains `pass`,
  `hash`, `salt`, `secret`, `token` or `otp` is dropped before the record is
  stored, so a legacy password hash never reaches QSPS. An unreadable line of a
  users file is not stored either.
- Each account gets the Client role and must set a new password. A client
  without an email gets the walk-in placeholder (no email) and claims the
  account at the counter once staff add a real email.
- **Never merged.** A record whose email or mobile is shared with another
  record of the file, or already belongs to a QSPS account, is held as
  **Needs review** with the reason. Correct the legacy data and upload a new
  file, or leave the record out.
- **Claiming.** The client opens _Claim my account_ on the sign-in page
  (`/claim-account`), or simply tries to sign in, and receives the set-password
  link by email. After setting a password they sign in normally, then complete
  their profile and accept the Privacy Notice. Announce the claim process to
  clients before cutover.

Sample: `samples/users.sample.csv` (rows U-1004 and U-1005 share an email and
are held for review; U-1006 has an impossible date; the `password_hash` column
is dropped).

## Later entities

Bookings and payments (MIG-3) and issued documents (MIG-4) add their own
sections here.
