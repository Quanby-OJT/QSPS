# Legacy import staging format (MIG-1 to MIG-5)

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

Sample: `samples/users.sample.csv` (U-1004 and U-1005 share an email and are
held for review, U-1009 and U-1010 match existing QSPS accounts and are held,
U-1006 has an impossible date; the `password_hash` column is dropped).

## Code mappings (`entity = code_mappings`)

Maps a code the legacy system used to the QSPS Service or Location it means.
A booking's `service_code` and `location_code` look here first, then at the
record's own `legacy_id` (from a Locations or Services import).

| Column        | Required | Rule                                                     |
| ------------- | -------- | -------------------------------------------------------- |
| `kind`        | yes      | `service` or `location`                                  |
| `legacy_code` | yes      | the code as the legacy system wrote it; stored uppercase |
| `qsps_code`   | yes      | the code of an existing QSPS Service or Location         |

The same mapping again is skipped; a code already mapped to something else is
invalid. Sample: `samples/code-mappings.sample.csv`.

## Bookings (`entity = bookings`)

**One row per booking item.** Rows with the same `booking_legacy_id` form one
booking and must agree on its reference, client, status and date.

| Column              | Required | Rule                                                                                   |
| ------------------- | -------- | -------------------------------------------------------------------------------------- |
| `legacy_id`         | yes      | the item's id in the legacy system; unique in the file                                 |
| `booking_legacy_id` | yes      | the booking's id in the legacy system                                                  |
| `reference_number`  | yes      | the original reference, up to 40 characters; unique                                    |
| `client_legacy_id`  | yes      | `legacy_id` of a client imported first (Client accounts)                               |
| `status`            | yes      | `completed`, `cancelled`, `refunded`, `forfeited`, `rejected`, or `paid` (future only) |
| `booked_at`         | yes      | when it was booked                                                                     |
| `service_code`      | yes      | resolves through the code mappings or a service's `legacy_id`                          |
| `location_code`     | yes      | resolves the same way                                                                  |
| `starts_at`         | yes      | the appointment start                                                                  |
| `ends_at`           | no       | after `starts_at`; default one hour later                                              |
| `fee_centavos`      | yes      | whole centavos, 0 or more                                                              |
| `item_status`       | no       | `booked`, `issued`, `rejected` or `no_show`; default from the booking status           |

- Dates and times are `YYYY-MM-DD HH:MM` in Asia/Manila, or ISO 8601 with a zone.
- Imported bookings are **read-only history**: they cannot be checked in,
  assessed, paid, rescheduled or cancelled. A **future paid** booking is the
  exception: it must match an open schedule slot with room (create the slot on
  Schedules first), takes one place and then works like any booking.
- A past item goes into the slot at that time, or into a disabled history slot,
  and never takes a place. No notification is sent.

Sample: `samples/bookings.sample.csv`.

## Payments (`entity = payments`)

Import after the bookings they belong to.

| Column              | Required | Rule                                                     |
| ------------------- | -------- | -------------------------------------------------------- |
| `legacy_id`         | yes      | unique                                                   |
| `booking_legacy_id` | yes      | a booking already imported                               |
| `reference`         | yes      | the original OR or transaction reference; unique         |
| `channel`           | yes      | as the legacy system wrote it, e.g. `cash`, `gcash`      |
| `amount_centavos`   | yes      | whole centavos                                           |
| `status`            | no       | `succeeded` (default), `refunded`, `failed` or `expired` |
| `paid_at`           | yes      | when it was paid                                         |

Imported payments get no QSPS e-Receipt; the original reference is the record.
The reconciliation CSV of a payments batch compares, per Manila day and in
total, the count and amount in the file with what was imported, and marks each
line `Equal` or `DIFFERENT`. Sample: `samples/payments.sample.csv`.

## Issued documents (`entity = documents`)

Documents the legacy system issued, so their QR codes and numbers still verify
on the public portal. Import after the code mappings, because each row's office
resolves through them. Only the record is imported: no PDF is drawn again.

| Column              | Required | Rule                                                                                   |
| ------------------- | -------- | -------------------------------------------------------------------------------------- |
| `legacy_id`         | yes      | the document's id in the legacy system (what its QR code or old URL carries); unique   |
| `document_type`     | yes      | a QSPS document type, e.g. `icv-record`, `sanitary-permit` (DOMAIN-MODEL.md section 4) |
| `document_number`   | yes      | as printed, kept exactly; unique per type in the file and in QSPS (case ignored)       |
| `issued_at`         | yes      | `YYYY-MM-DD` (midnight, Asia/Manila) or a date and time; not in the future             |
| `location_code`     | yes      | the issuing office; resolves through the code mappings or a location's `legacy_id`     |
| `status`            | no       | `valid` (default) or `revoked`                                                         |
| `valid_until`       | no       | last valid day, `YYYY-MM-DD`, not before the issue date; blank when it does not expire |
| `holder_name`       | yes      | the holder as printed; public verification shows it masked                             |
| `holder_birth_date` | no       | `YYYY-MM-DD`; needed for the manual check by number and birth date, never shown        |

- An unknown `document_type` or office is invalid, never guessed.
- Each document gets a new QSPS Verification Token. Its old QR code keeps
  working: `/verify/legacy/<old path>?<old query>` (where the old verification
  host is redirected) and `?qr=<scanned text>` read the `legacy_id` out of the
  content. The reader for the real QR format arrives with MIG-5.
- Anyone can also check one at `/verify/legacy` by its number and the holder's
  birth date.
- Staff can revoke an imported document; verification shows that at once. A
  legacy document is never reissued.

Sample (made-up data): `samples/documents.sample.csv`. Several rows are
invalid on purpose to show the dry-run; `samples/legacy-qr.sample.txt` holds old
QR contents that verify after the commit.

## Sample files and expected counts

`samples/README.md` lists every sample file, the counts and reasons a dry-run
and a commit produce, and what to check afterwards (RON-284). `demo/` holds a
larger made-up set built on them (RON-288), `demo-qr/` its printable QR codes,
`tools/generate-demo-legacy.mjs` the generator, and `LEGACY-DEMO-SCRIPT.md` the
step-by-step demo.

## Order of a full import

Locations, Services, Client accounts, Code mappings, Bookings, Payments,
Issued documents.

## Producing the files and cutting over (MIG-5)

`tools/legacy-migration/` turns a restored copy of the legacy database into
these files (`extract`), rehearses the load as dry-runs with a sign-off sheet
(`rehearse`), and checks BOQ's legacy QR samples (`check-qr`). Until the real
dump is handed over it runs against a made-up legacy database. The cutover
steps, owners, checks and rollback are in `CUTOVER-RUNBOOK.md`.
