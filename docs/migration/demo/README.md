# Dummy legacy dataset (RON-288)

A few hundred **made-up** legacy records, with some broken on purpose, for
demonstrating the migration pipeline end to end. TOR: R019, R144, R145, R191
(demo only; the real migration is RON-248).

**Flagged as demo:** every id starts with `DEMO-`, every row has `demo = true`
(an extra column the importer keeps in the stored record and ignores), emails are
`demo.client…@example.test`, mobiles are fake `0917 000 3xxx` numbers, and names
are invented ("Alma Demoson 001"). No real person is in these files.

It builds on the RON-284 samples in `../samples/` and does not copy them: the
code mappings it uses (`OLD-YF`, `OLD-MV`, `OLD-PE`, `L-MNL`, `L-CEB`, `L-CRK`)
are the ones in `../samples/code-mappings.sample.csv`, so load the samples first.

## Regenerate

```bash
node docs/migration/tools/generate-demo-legacy.mjs
```

Deterministic: a rerun writes byte-identical files. It writes the four CSV
files, `manifest.json`, the QR content lists and the PNG codes in
`../demo-qr/`. All dates are 2022 to 2025, so the counts below do not change
with the calendar.

## Files and expected counts

Measured on a freshly seeded demo database (`pnpm db:seed:demo`) after the
RON-284 samples were committed.

| File                 | Rows | Dry-run (valid / invalid / duplicate / review) | Commit (imported / invalid / duplicate / review) |
| -------------------- | ---: | ---------------------------------------------- | ------------------------------------------------ |
| `users.demo.csv`     |  209 | 200 / 4 / 2 / 3                                | 200 / 4 / 2 / 3                                  |
| `bookings.demo.csv`  |  304 | 0 / 302 / 2 / 0 (clients not committed yet)    | 294 / 8 / 2 / 0                                  |
| `payments.demo.csv`  |  238 | 0 / 237 / 1 / 0 (bookings not committed yet)   | 231 / 6 / 1 / 0                                  |
| `documents.demo.csv` |  252 | 245 / 6 / 1 / 0                                | 245 / 6 / 1 / 0                                  |

294 booking items make 260 bookings (some have two services). A second commit
run skips every imported row.

Rows broken on purpose, always at the end of each file:

- **users**: 2 repeated `legacy_id`; "name is required"; "A client needs an email
  or a mobile number"; impossible birth date (30 Feb); "email is not a valid
  address"; two rows sharing an email (both held for **review**); an email that
  already belongs to a QSPS account (review).
- **bookings**: 2 repeated `legacy_id`; unknown client (twice: one never existed,
  one is the rejected user DEMO-U-9001); unknown service code; unknown office;
  impossible `booked_at`; missing reference; `ends_at` before `starts_at`; a past
  booking marked `paid`.
- **payments**: repeated `legacy_id`; unknown booking (twice: one is the rejected
  booking DEMO-B-9005); impossible `paid_at`; missing reference; negative amount;
  unknown status `pending`.
- **documents**: repeated `legacy_id`; a document number used twice; unknown type
  `old-health-card`; issued in 2099; unknown office; missing holder name;
  impossible date (29 Feb 2021).

The payments reconciliation report (CSV) shows each day `Equal` and the total
`DIFFERENT` (236 readable payments for PHP 313,200.00 in the file, 231 imported
for PHP 307,400.00), because the broken rows are not imported.

## Printable QR codes (`../demo-qr/`)

| File                     | Content                                                   | Expected  |
| ------------------------ | --------------------------------------------------------- | --------- |
| `demo-qr-1-bare-id.png`  | `DEMO-DOC-00001`                                          | valid     |
| `demo-qr-2-old-url.png`  | `https://legacy-boq.example/verify.php?id=DEMO-DOC-00002` | valid     |
| `demo-qr-3-old-path.png` | `https://legacy-boq.example/certificates/DEMO-DOC-00003`  | valid     |
| `demo-qr-4-revoked.png`  | `https://legacy-boq.example/verify.php?id=DEMO-DOC-00004` | revoked   |
| `demo-qr-5-unknown.png`  | `https://legacy-boq.example/verify.php?id=DEMO-DOC-00000` | not found |

`legacy-qr.demo.txt` (4 lines) and `legacy-qr-unknown.demo.txt` (1 line) hold
the same contents for `pnpm -F @repo/legacy-migration check-qr`.
`legacy-boq.example` is a reserved, made-up host.

The step-by-step presentation is in `../LEGACY-DEMO-SCRIPT.md`.
