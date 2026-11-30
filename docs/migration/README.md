# Legacy import staging format (MIG-1)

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

* **CSV** (`.csv`, UTF-8, comma-separated, RFC 4180 quoting) with a header row,
  or **JSON Lines** (`.jsonl` / `.ndjson`, one JSON object per line).
* Column names are case-insensitive; extra columns are kept in the stored
  record but ignored.
* At most 5 MB and 5,000 records per file. Blank lines are skipped.
* `legacy_id` is the record's id in the legacy system. It must be unique within
  a file and stable across re-runs.
* Flags accept `true`/`false`, `1`/`0`, `yes`/`no` (case ignored).
* A reference that cannot be resolved makes the record invalid. The importer
  never guesses.

## Locations (`entity = locations`)

| Column | Required | Rule |
| -- | -- | -- |
| `legacy_id` | yes | 1 to 100 characters |
| `code` | yes | 1 to 32 characters; stored uppercase; must not be used by another location |
| `name` | yes | 1 to 150 characters |
| `address` | yes | 1 to 500 characters |
| `region` | yes | 1 to 120 characters |
| `is_active` | no | flag, default `true` |

Sample: `samples/locations.sample.csv`.

## Services (`entity = services`)

| Column | Required | Rule |
| -- | -- | -- |
| `legacy_id` | yes | 1 to 100 characters |
| `category_code` | yes | code of an existing Service Category (case ignored) |
| `code` | yes | 1 to 32 characters; stored uppercase; must not be used by another service |
| `name` | yes | 1 to 150 characters; unique within its category |
| `fee_centavos` | yes | whole number of centavos, 0 or more (PHP 150.00 = `15000`) |
| `requires_approval` | no | flag, default `false` |
| `is_active` | no | flag, default `true` |

Imported services issue no document (`document_type` null); an administrator
sets it on the Services screen. Sample: `samples/services.sample.jsonl`.

## Later entities

Users (MIG-2), bookings and payments (MIG-3) and issued documents (MIG-4) add
their own sections here.