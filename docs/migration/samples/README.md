# Legacy sample files (RON-284)

Small, hand-made staging files that show every outcome of an import: valid,
invalid (with the reason), duplicate, held for review, imported and skipped.
TOR: R019, R144, R145, R191.

**Made-up data only.** Names are invented, emails use the reserved
`example.com` / `example.test` domains, mobiles are fake `0917 000 xxxx`
numbers, holders are "Sample Holder …". No real person is in these files.

The larger demo set built from these rules is in `../demo/` (RON-288).

## Files

| File                           | Entity          | Rows | What it shows                                                                                               |
| ------------------------------ | --------------- | ---- | ----------------------------------------------------------------------------------------------------------- |
| `locations.sample.csv`         | `locations`     | 6    | 2 new offices; a repeated `legacy_id`; a missing address; a code QSPS already uses; a bad flag.             |
| `services.sample.jsonl`        | `services`      | 5    | JSON Lines; 2 new services; an unknown category; a negative fee; a repeated `legacy_id`.                    |
| `users.sample.csv`             | `users`         | 14   | Shared email (both held), an impossible date, missing name, no contact, an email or mobile already in QSPS. |
| `code-mappings.sample.csv`     | `code_mappings` | 10   | Old service and office codes; an unknown QSPS code; an unknown kind; the same legacy code twice.            |
| `bookings.sample.csv`          | `bookings`      | 14   | Two-item booking, a future paid booking; unknown client/service/office, bad date, missing reference, …      |
| `payments.sample.csv`          | `payments`      | 11   | Cash and GCash; unknown booking, bad date (31 Feb), missing reference, negative amount, unknown status.     |
| `documents.sample.csv`         | `documents`     | 12   | Valid and revoked certificates; number used twice, unknown type, future date, expiry before issue, …        |
| `legacy-qr.sample.txt`         | -               | 4    | Old QR contents (bare id, `verify.php?id=`, `/verify/<id>`, `?document_id=`) that must verify.              |
| `legacy-qr-unknown.sample.txt` | -               | 3    | Contents that must **not** verify (unknown id, an id whose row was rejected, a URL without an id).          |
| `manifest.json`                | -               | -    | Load order, so the MIG-5 `rehearse` script can load this folder.                                            |

`users.sample.csv` keeps a `password_hash` column on purpose: the importer drops
it before anything is stored.

## Run them

Start QSPS on a **disposable local database** seeded with `pnpm db:seed:demo`
(the mappings point at demo services such as `YV-FAX`), sign in as
`admin@qsps.local` and copy the `Cookie` header from the browser. Then:

```bash
cd tools/legacy-migration
export QSPS_API_URL=http://localhost:3000/api/v1 QSPS_COOKIE="<cookie>"
pnpm rehearse -- --run ../../docs/migration/samples                              # dry-run
pnpm rehearse -- --run ../../docs/migration/samples --commit --staging-copy      # commit
pnpm check-qr -- ../../docs/migration/samples/legacy-qr.sample.txt               # 4 of 4 verify
pnpm check-qr -- ../../docs/migration/samples/legacy-qr-unknown.sample.txt       # 0 of 3 (exit 1, expected)
```

Reports land in `samples/reports/` and `rehearsal.md` (git-ignored). The same
files can be uploaded one by one on Administration > Data import.

A commit rehearsal makes 14 upload and commit calls; the backend's strict limit
is 10 per minute (`THROTTLE_STRICT_LIMIT`), and `rehearse` stops at a 429. On a
local backend raise the limit for that run, or wait a minute and run again
(rows already imported are skipped, never duplicated).

## Expected counts

Measured on a freshly seeded demo database (6 Dec 2026). "Committed" is the
commit rehearsal, where each file sees the files committed before it.

| File                       | Source | Dry-run alone: valid / invalid / duplicate / review | Committed: imported / invalid / duplicate / review | Second commit run |
| -------------------------- | -----: | --------------------------------------------------- | -------------------------------------------------- | ----------------- |
| `locations.sample.csv`     |      6 | 2 / 3 / 1 / 0                                       | 2 / 3 / 1 / 0                                      | 2 skipped         |
| `services.sample.jsonl`    |      5 | 2 / 2 / 1 / 0                                       | 2 / 2 / 1 / 0                                      | 2 skipped         |
| `users.sample.csv`         |     14 | 4 / 5 / 1 / 4                                       | 4 / 5 / 1 / 4                                      | 4 skipped         |
| `code-mappings.sample.csv` |     10 | 6 / 3 / 1 / 0 (`L-SMP` waits for the location)      | 7 / 2 / 1 / 0                                      | 7 skipped         |
| `bookings.sample.csv`      |     14 | 0 / 13 / 1 / 0 (clients and mappings not committed) | 6 / 7 / 1 / 0                                      | 6 skipped         |
| `payments.sample.csv`      |     11 | 0 / 10 / 1 / 0 (bookings not committed)             | 5 / 5 / 1 / 0                                      | 5 skipped         |
| `documents.sample.csv`     |     12 | 0 / 11 / 1 / 0 (mappings not committed)             | 4 / 7 / 1 / 0                                      | 4 skipped         |

Reasons, in row order (committed run):

- **locations**: LOC-1001 and LOC-1002 imported; row 3 "Same legacy_id as row 1"; LOC-1003 "address is required"; LOC-1004 'Code "MNL" is already used by an existing location'; LOC-1005 "is_active must be true or false".
- **services**: SVC-2001 and SVC-2002 imported; SVC-2003 'Unknown category_code "no-such-category"'; SVC-2004 "fee_centavos must be a whole number of centavos, 0 or more"; row 5 duplicate.
- **users**: U-1001, U-1002, U-1003 (mobile only) and U-1013 imported; U-1004 and U-1005 **review** "Same email as row …"; U-1006 (30 Feb) and U-1012 (2099) "birth_date must be a past date in YYYY-MM-DD form"; U-1007 "name is required"; U-1008 "A client needs an email or a mobile number"; U-1009 **review** "Email belongs to an existing QSPS account" (an already-claimed account); U-1010 **review** "Mobile number belongs to an existing QSPS account"; U-1011 "email is not a valid address"; row 13 duplicate. The `password_hash` column is dropped.
- **code mappings**: 7 imported; OLD-ZZ 'Unknown QSPS service code "NO-SUCH-SERVICE"'; `office` 'kind must be "service" or "location"'; row 10 "Same kind and legacy_code as row 1".
- **bookings**: I-5001 to I-5005 and I-5008 imported (I-5005 is the future paid booking on 15 Dec 2026, 09:00 Manila Yellow Fever; it takes a place in that slot); I-5006 unknown client U-9999; I-5007 unknown service code; I-5009 bad `booked_at`; I-5010 "reference_number is required"; I-5011 unknown location L-ZZZ; I-5012 "ends_at must be a date and time after starts_at"; I-5013 "A paid booking must be in the future …"; row 14 duplicate.
- **payments**: P-5001 to P-5004 and P-5006 imported; P-5005 unknown booking B-9999; P-5007 bad `paid_at`; P-5008 "reference is required"; P-5009 negative amount; P-5010 "status must be one of succeeded, refunded, failed, expired"; row 11 duplicate.
- **documents**: DOC-9001 (valid), DOC-9002 (revoked), DOC-9003 and DOC-9006 (expired) imported; DOC-9004 "document_type and document_number are also used by row 1"; DOC-9005 unknown type; DOC-9007 "valid_until cannot be before the issue date"; DOC-9008 "issued_at cannot be in the future"; DOC-9009 bad date; DOC-9010 unknown location; DOC-9011 "holder_name is required"; row 12 duplicate.

`I-5005` is a future booking dated 15 Dec 2026. After that day it becomes
invalid ("A paid booking must be in the future …"): move its dates forward
together with `P-5003` and update the counts.

## What to try after the commit

- **Legacy verification**: open `/verify/legacy/verify.php?id=DOC-9001` (valid),
  `?id=DOC-9002` (revoked) or `/verify/legacy` and enter `BOQ/ICV/2019/0001` with
  birth date 1985-06-30. `DOC-0000` is not found.
- **Claim**: sign in as `claim.demo@example.com` with any password. QSPS sends
  the set-password link (no password is ever imported); after setting one the
  client signs in normally.
- **Review queue**: the users batch shows the 4 held rows with their reasons.
