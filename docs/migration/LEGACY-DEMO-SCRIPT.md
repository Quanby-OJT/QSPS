# Legacy migration demo script (RON-288)

About 10 minutes. Shows a dummy legacy run going through the real pipeline:
upload (dry-run), review, commit, reports, old QR codes, and a migrated client
claiming their account. Made-up data only (`demo/`, `samples/`). The real
migration is RON-248 and follows `CUTOVER-RUNBOOK.md`.

## Before the demo

1. A disposable database seeded with the demo data:
   `pnpm db:reset:demo` (see `docs/seed/README.md`). Never a shared or
   production database.
2. QSPS running (`pnpm dev`), and email delivery working, or a mail catcher, to
   show the sign-in code and the claim email.
3. Print or open the PNG codes in `demo-qr/` on a second screen.
4. Optional, to skip the uploads on stage: load everything once beforehand.
   Sign in, copy the `Cookie` header, then:

   ```bash
   cd tools/legacy-migration
   export QSPS_API_URL=http://localhost:3000/api/v1 QSPS_COOKIE="<cookie>"
   pnpm rehearse -- --run ../../docs/migration/samples --commit --staging-copy
   pnpm rehearse -- --run ../../docs/migration/demo --commit --staging-copy
   ```

   The two commit runs make 22 upload and commit calls; the backend allows 10 per
   minute (`THROTTLE_STRICT_LIMIT`). Raise the limit on the local backend for the
   preparation, or wait a minute between files.

## On stage

1. **Sign in** as `admin@qsps.local` (password, then the emailed code) and open
   **Administration > Data import**.
2. **Code mappings first.** Upload `samples/code-mappings.sample.csv` as
   _Code mappings_. The dry-run shows 6 valid, 3 invalid (an unknown QSPS code,
   an unknown kind, and `L-SMP`, whose office is only in
   `samples/locations.sample.csv`) and 1 duplicate. Commit it. (With the sample
   locations committed first it is 7 valid, 2 invalid.)
3. **Clients.** Upload `demo/users.demo.csv` as _Client accounts_. Point out:
   209 records, 200 valid, 4 invalid with their reasons, 2 duplicates and 3 held
   for **review** (a shared email, an email QSPS already has). No password
   column exists in QSPS: legacy passwords are never imported. Commit: 200
   imported.
4. **Bookings, then payments.** Upload `demo/bookings.demo.csv` (294 valid, 8
   invalid, 2 duplicates) and commit; then `demo/payments.demo.csv` (231 valid,
   6 invalid, 1 duplicate) and commit.
5. **Reports.** On the payments batch, download the reconciliation report: each
   day is `Equal`, the total is `DIFFERENT` because the broken rows were not
   imported (236 readable payments in the file, 231 imported), and the file's
   sha256 and the imported checksum are listed. Filter the records by _Invalid_
   to show each reason.
6. **Documents.** Upload `demo/documents.demo.csv` (245 valid, 6 invalid, 1
   duplicate) and commit.
7. **Old QR codes.** Open the public site at `/verify/legacy` and scan or type:
   - `demo-qr-1-bare-id.png`: valid, holder masked;
   - `demo-qr-2-old-url.png`: an old `verify.php?id=` link, valid;
   - `demo-qr-3-old-path.png`: an old path link, valid;
   - `demo-qr-4-revoked.png`: revoked;
   - `demo-qr-5-unknown.png`: not found.

   An old link also works when its host is redirected:
   `/verify/legacy/verify.php?id=DEMO-DOC-00002`. The manual check takes the
   printed number and the holder's birth date (both are in `documents.demo.csv`).
   On a phone, scan the same codes in the app's scanner.

8. **Claim.** On the sign-in page choose _Claim my account_ (or just try to sign
   in) as `demo.client007@example.test`. QSPS emails the set-password link; set a
   password and sign in. The client then completes the profile and accepts the
   Privacy Notice.
9. **Re-run safety.** Upload `demo/users.demo.csv` again and commit: every
   imported record is **skipped**, nothing is duplicated.

## Afterwards

`pnpm db:reset:demo` puts the database back to the plain demo data.
