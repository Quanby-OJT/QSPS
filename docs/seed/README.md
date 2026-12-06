# Demo seed data (RON-280 to RON-283, RON-294)

One command builds a complete, realistic **made-up** dataset for development,
staging and the demo; one command resets it. Every name, email and mobile
number is fake (`@qsps.local` staff, `@example.test` clients, `0917-000-xxxx`
mobiles). No real personal data is used anywhere.

## Commands

From the repository root:

| Command              | What it does                                                                                                       |
| -------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `pnpm db:seed`       | Base seed only: RBAC catalog, admin, two sample clients (unchanged).                                               |
| `pnpm db:seed:demo`  | Guard check → `migrate` → base seed → demo datasets. Safe to run again: a second run on the same day adds nothing. |
| `pnpm db:reset:demo` | Guard check → drops the `public` and `drizzle` schemas of the database in `DATABASE_URL` → `db:seed:demo`.         |

`db:reset:demo` works only on the database named in `DATABASE_URL`; it never
names or touches another database. It drops schemas rather than deleting rows
because the audit log refuses `DELETE`/`TRUNCATE` by design. Cluster roles
(`qsps_archiver`, …) are left alone.

Each run prints the row count of every table it writes. Run `db:seed:demo`
twice: the two lists must be identical.

### Environment

| Variable                | Needed | Meaning                                                                                                                |
| ----------------------- | ------ | ---------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`          | yes    | The database to seed. Must be local unless `ALLOW_REMOTE_SEED=true`.                                                   |
| `SEED_DEFAULT_PASSWORD` | no     | Password of every seeded demo account. Unset: the default `password123` (named in the output). Never printed when set. |
| `SEED_ADMIN_PASSWORD`   | no     | Password of `admin@qsps.local` only; unset: `SEED_DEFAULT_PASSWORD`, then `password123`.                               |
| `DEMO_MODE`             | no     | `true`/`1` (case ignored, spaces ignored) turns the demo on: GCash, Maya, card and Link.Biz on the demo gateways, production allowed.                  |
| `PAYMENT_FAKE_ENABLED`  | no     | Legacy switch: `true` enables the gateway channels on the fake provider (not linkbiz).                                 |
| `ALLOW_REMOTE_SEED`     | no     | `true` permits a non-local, non-production database.                                                                   |

Do **not** put `DEMO_MODE` in an `.env` file; set it for the one run:

```bash
DEMO_MODE=true NODE_ENV=production pnpm db:seed:demo   # bash
```

```powershell
$env:DEMO_MODE='true'; $env:NODE_ENV='production'; pnpm db:seed:demo
Remove-Item Env:DEMO_MODE, Env:NODE_ENV
```

### Production guard

| `NODE_ENV`    | `DEMO_MODE`   | Result                                                          |
| ------------- | ------------- | --------------------------------------------------------------- |
| `production`  | unset / false | **Refused** before any connection (exit 1). Nothing is touched. |
| `production`  | `true` / `1`  | Loud warning on stderr, then runs (demo environment).           |
| anything else | any           | Runs (local database only, unless `ALLOW_REMOTE_SEED=true`).    |

The guard runs first (`src/seed/guard-check.ts`), before `migrate`, and again
inside each script. It is unit-tested in `packages/db/src/seed-guard.spec.ts`
and `packages/db/src/seed/demo-env.spec.ts`.

## Code layout

`packages/db/src/seed/`:

| File                   | Role                                                                                       |
| ---------------------- | ------------------------------------------------------------------------------------------ |
| `demo-seed.ts`         | Entry point: runs the modules in order in **one transaction**, then prints the row counts. |
| `reset-demo.ts`        | Empties the `DATABASE_URL` database (schemas `public`, `drizzle`).                         |
| `guard-check.ts`       | Guard only; first step of both scripts.                                                    |
| `demo-env.ts`          | Reads and checks the environment (pure, unit-tested).                                      |
| `audit.ts`             | Appends audit rows that keep the FND-3 hash chain valid (`pnpm audit:verify`).             |
| `payments.ts`          | `buildSeedPayment(...)`: the only place a seeded `payments` row is built.                  |
| `random.ts`, `time.ts` | Deterministic randomness and Asia/Manila calendar helpers.                                 |
| `counts.ts`            | The tables whose counts are printed and compared.                                          |
| `expedite-demo.ts`     | RON-297: the fully booked day, the closed day and the expedite requests (below).           |
| `transaction-monitor.ts` | RON-294: known transactions and the Transaction monitor's missing coverage (below).      |

Idempotency rules: reference rows are upserted on their natural key; seeded
accounts keep their existing password (to apply a new `SEED_DEFAULT_PASSWORD`,
or to switch an already-seeded database to the default `password123`, run `pnpm -F @repo/db exec tsx src/seed/demo-seed.ts --force-password` (and
`tsx src/seed.ts --force-password` for `admin@qsps.local`), or
`pnpm db:reset:demo`); history is generated once
(a re-run finds the seeded bookings and skips it); audit rows carry
`user_agent = qsps-demo-seed/<key>` and are never written twice.

## Datasets and the TOR items they enable

### Reference data (`seed/reference.ts`, RON-281)

On top of what `pnpm db:migrate` already holds (22 stations, 8 categories, 10
services, 7 payment channels, published forms):

| Dataset          | What is seeded                                                                                                                                                                                                                                                                                                                                                           | TOR              |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------- |
| Locations        | All 22 migrated stations stay active; `TST` "Test Station (disabled)" is added inactive and unreferenced.                                                                                                                                                                                                                                                                | R103             |
| Services         | New `YV-FAX` (Yellow Fever, ICV) and `MENINGO-VAX` (ICV); `PHYSICAL-EXAM`, `SANITARY-PERMIT`, `FOOD-SAFETY-SEMINAR`, `WATER-TESTING` activated with demo fees; disabled `TEST-DISABLED`; the other migrated services stay disabled.                                                                                                                                      | R104, R005       |
| Forms            | `YV-FAX` v1 retired + v2 published (4 questions), `MENINGO-VAX` v1 draft, `TEST-DISABLED` v1 disabled; the migrated published forms are kept.                                                                                                                                                                                                                            | R108             |
| Schedules        | Manila, Cebu, Davao and Clark: every weekday from today to the end of next month, 08:00-11:00 and 13:00-16:00, plus today (any weekday) and Manila today until 23:00. The month after next is **empty**. One **disabled** slot (Manila, Yellow Fever, next weekday 13:00). One **full** slot is added with the history (below). Past slots are created with the history. | R111, R112       |
| Policies         | Hold 60 min, arrival cutoff 30 min, 2 reschedules ≥ 24 h before, expedite on, VIP limit 5/day, no-show forfeits, refund window 30 days, retention (audit 365, notifications 180, payment events 365 days), support contact. Inserted only if the key has no row.                                                                                                         | R115, R057, R060 |
| Policy documents | Refund policy v1 + v2 (acceptance required), hold/no-show policy, expedite/VIP notice (Yellow Fever and Meningococcal only), one withdrawn notice. Acceptances are added with the history.                                                                                                                                                                               | R115, R009       |
| Announcements    | Showing, scheduled, ended and inactive. Placeholder images are written to the backend's local storage (`apps/backend/.storage`, or `SEED_STORAGE_DIR`).                                                                                                                                                                                                                  | R234, R235       |
| Payment channels | Off: any channel still enabled on a `demo-*` gateway is disabled, the rest left as they are (all disabled after migrate). `PAYMENT_FAKE_ENABLED=true` (legacy): GCash, Maya and card enabled on the fake provider with demo fees. `DEMO_MODE=true`: GCash, Maya, card and Link.Biz enabled on `demo-gcash`, `demo-maya`, `demo-card`, `demo-linkbiz` with demo fees. BancNet, GrabPay and 7-Eleven stay disabled. The cashier (onsite) channel is always available.                                                                                            | R057, R060       |
| Kiosks           | "Manila lobby kiosk 1" active, "Cebu lobby kiosk" revoked. Their tokens are thrown away: register a new kiosk to use one.                                                                                                                                                                                                                                                | R005             |

Book as a client: Manila, Yellow Fever Vaccination, today or any later weekday.
The next weekday's 09:00 slot is full and the 13:00 slot is disabled.

### Accounts (`seed/users.ts`, RON-282)

TOR: R027, R036, R053, R102, R206-R228, R209, R061-R065.

**Password:** every account below uses **`password123`** unless
`SEED_DEFAULT_PASSWORD` is set (then that value, never printed);
`admin@qsps.local` uses `SEED_ADMIN_PASSWORD` first. The default is public on
purpose, for development and demos: set `SEED_DEFAULT_PASSWORD` (and
`SEED_ADMIN_PASSWORD`) for any environment other people can reach. A
production-mode demo (`DEMO_MODE=true`) that falls back to it prints a loud
warning. A database seeded before keeps its old passwords: run
`pnpm db:reset:demo`, or the seed with `--force-password`, to switch.

**Staff** (`@qsps.local`). All have MFA on, as AUTH-2 requires: sign in with
the password, then choose the emailed code. In development the backend prints
emails to its console (no `SMTP_HOST`). No authenticator secret is seeded.

| Email                          | Role               | Scope                                         |
| ------------------------------ | ------------------ | --------------------------------------------- |
| `admin@qsps.local`             | Super Admin        | nationwide (base seed; MFA turned on here)    |
| `admin2@qsps.local`            | Super Admin        | nationwide; the second approver (RON-254 AC3) |
| `sysadmin@qsps.local`          | System Admin       | nationwide                                    |
| `moduleadmin.mnl@qsps.local`   | Module Admin       | Manila, Immunization only                     |
| `processing.mnl@qsps.local`    | Processing Officer | Manila                                        |
| `processing.mnlceb@qsps.local` | Processing Officer | Manila and Cebu                               |
| `cashier.mnl@qsps.local`       | Cashier            | Manila                                        |
| `cashier.ceb@qsps.local`       | Cashier            | Cebu                                          |
| `cashier.dvo@qsps.local`       | Cashier            | Davao                                         |
| `cashier.crk@qsps.local`       | Cashier            | Clark                                         |
| `collecting.mnl@qsps.local`    | Collecting Officer | Manila                                        |
| `auditor@qsps.local`           | Auditor            | nationwide, read-only                         |
| `disabled.staff@qsps.local`    | Processing Officer | Manila; **disabled** (sign-in refused)        |

The RPT-4 scope-test account (`scope-staff@qsps.local`) is a development
fixture owned by `seed-dev-fixtures.ts`, not part of the demo.

**Clients** (`@example.test`, Client role):

| Email                                | State                                                                                                                                         |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `client.verified@example.test`       | Verified email, profile complete, MFA off. Has upcoming and past bookings.                                                                    |
| `client.mfa@example.test`            | Verified, MFA on: password plus the emailed code.                                                                                             |
| `client.unverified@example.test`     | Email not verified: sign-in asks to verify first; profile not complete.                                                                       |
| `client.mobile@example.test`         | Verified mobile `+63 917 000 0104`, SMS notifications on.                                                                                     |
| `client.legacy@example.test`         | Migrated from the legacy system, not yet claimed: no password. Signing in sends the set-password link (claim).                                |
| `client.delete@example.test`         | No active booking or refund: can delete their account (AUTH-5). There is no separate "pending deletion" state in QSPS: deletion is immediate. |
| `client.expedite@example.test`       | RON-297: no booking at all, verified mobile `+63 917 000 0105` with SMS on. Use it to send an expedite request (one active schedule per client, RON-250, stops a client who has a booking). Decisions arrive by email and in the demo SMS inbox. |
| `client.expedite.pending@`, `.approved@`, `.rejected@example.test` | RON-297: own the seeded expedite requests below, one per state. |
| `client01` … `client24@example.test` | History clients (bookings over the last 12 months), fake mobiles `+63 917 000 02xx`.                                                          |

### History and live work (`seed/transactions.ts`, RON-283)

Generated once, deterministically (seeded random), relative to the day of the
run (Asia/Manila). A re-run finds the seeded bookings and adds nothing.

TOR: R014 (partial), R033-R051, R057-R060, R088-R090, R094-R099, R106, R107,
R109, R115, R124, R128, R132-R142, R173, R209, R217, R221, R232-R237. There is
no support-ticket table, so none are seeded.

| Dataset                    | What is seeded                                                                                                                                                                                                                     |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 13 months of bookings      | Every weekday for the last ~395 days: Manila busiest, then Cebu, Davao and Clark. Completed, hold expired, client cancelled, no-show, forfeited, refunded, refund rejected, expedite rejected; regular, walk-in, VIP and expedite. |
| Payments and receipts      | Cashier (onsite: cash/card/check) and online through the demo gateways (`demo-gcash`, `demo-maya`, `demo-card`) with WT-A's transaction numbers (`GC-`/`MY-`/`CD-YYMMDD-XXXXXXXX`), built only through `buildSeedPayment(...)`, which flags online ones `is_simulated` (cashier ones never); a receipt and payment events per paid booking.                                                                  |
| Documents                  | Certificates for completed bookings with real `document_sequences` numbers; a few revoked. The summary prints one valid and one revoked number to try on `/verify`.                                                                |
| Today                      | Unpaid bookings waiting at the Manila and Cebu cashiers (until 19:00), a processing queue with one item in every state, the **full** slot (next weekday 09:00, Manila Yellow Fever, 2 of 2).                                       |
| Upcoming                   | 24 future bookings incl. on-hold, VIP and expedite pending/approved/rejected.                                                                                                                                                      |
| Refunds and exceptions     | Refund requests in every state; payment exceptions open, rebooked and refund requested.                                                                                                                                            |
| Collection reports         | `collecting.mnl`: days ≥ 7 ago verified (with deposit), 3-6 days ago closed, the last days still open. Cashier sessions for the cashiers.                                                                                          |
| Change approvals           | Two pending service-fee changes by `admin` (approve as `admin2`; `admin` cannot approve their own), one approved channel change, one rejected policy change.                                                                       |
| Settlement demo day       | With `DEMO_MODE=true` the summary names the latest finished day (last 7) with demo payments per gateway, e.g. `2026-12-05: demo-gcash 3`: generate and import its file on Settlement reconciliation. Nothing extra is written. |
| Demo SMS inbox             | With `DEMO_MODE=true` and an empty inbox, two sample messages for `client.mobile` (`+63 917 000 0104`). Codes requested during the demo (sign-in, mobile verification) arrive there too. |
| Notifications and policies | Confirmation and payment emails (sent and failed); policy acceptances.                                                                                                                                                             |
| Audit log                  | Sign-ins, failed sign-ins, data entry, changes, approvals, payments and configuration, chained so `pnpm audit:verify` passes. Older rows fall outside the seeded retention windows, so the archive job has work. Booking, check-in, certificate issue, refund settle and document rows target the row id, as the services do, so the Transaction monitor's timeline and "Acting user" filter find them (RON-294; a database seeded before RON-294 needs `pnpm db:reset:demo` for this). |

Reports (dashboard, schedule and sales) show data for day, week, month and year.

### Expedite booking (`seed/expedite-demo.ts`, RON-297)

TOR: R088, R106, R111. Runs after the history; the summary prints both days.

| Dataset | What is seeded |
| --- | --- |
| Fully booked day | The first weekday a week from today: every slot of every bookable service at Manila, Cebu, Davao and Clark is full (an empty slot gets capacity 1 and one unpaid "pay at the cashier" booking by a history client; a partly booked one gets its capacity lowered to its bookings). Includes **Water Testing at Cebu**. |
| Closed day | The next weekday: every slot of every bookable service at the four stations is blocked ("Station closed for a holiday (demo)"). |
| Expedite requests | Waiting: Water Testing at Cebu on the fully booked day. Approved: Water Testing at Davao, placed one over capacity on the fully booked day, to pay at the cashier. Rejected: Sanitary Permit at Clark on the closed day, with the reason. Audited; the decided ones have their email. |

Try it: sign in as `client.expedite@example.test`, open **Expedite request**,
pick Cebu and Water Testing: the fully booked day is marked Unavailable and
can be requested, and an Available day says to book it normally. Then approve
or reject it as `admin@qsps.local` on **Expedite requests**. A re-run finds
the days it already prepared (today or later) and changes nothing; the
requests are written once per database.

### Transaction monitor (`seed/transaction-monitor.ts`, RON-294)

TOR: R033 (every transaction with user, action, date and time), R034 (search
and filters), R035 (PDF and CSV export). Open **Administration → Transaction
monitor** (permission `reports.transactions:read`; Super Admin, System Admin
and Auditor have it). Runs after the expedite data; it adds only what the
history lacks:

| Dataset | What is seeded |
| --- | --- |
| Known transactions | The 13 below, with **fixed** Manila timestamps (June to 4 December 2026) so their reference and transaction numbers never change. Written once per database (found again by reference number). |
| Coverage | 24 bookings, one a week over the last ~6 months (generated once, relative to the first run), at Manila, Cebu, Davao and Clark: **Landbank Link.Biz** payments, `initiated` (abandoned checkout) and `pending` payments, client and staff **reschedules**, check-ins, failed-then-paid, refunded. |
| Today | 5 bookings made earlier today (booked, paid by Link.Biz, a Davao walk-in paid at the cashier, a client cancellation, a Maya checkout still on hold), keyed by the day so the Today and This week filters have rows after any later re-seed. A second run on the same day adds nothing; a run on a later day adds that day's 5. |

Every monitor row has a client (user), a status (action), and a date and time;
its timeline shows booked, paid / collected, check-in, assessment, certificate
issued, reschedule, cancelled, refund requested/approved/settled with the
acting user. Gateway confirmations and hold expiries are system actions (no
user), as in production. Booking ids and receipt numbers depend on the
database; reference numbers and transaction numbers do not.

The CSV/PDF export (Export CSV / Export PDF) has the columns Reference Number,
Client, Client Email, **Created By**, **Action**, Booking Status, Booking Kind,
Total, **Date (Asia/Manila)**, **Time (Asia/Manila)** and Created At (UTC).

**Known transactions.** Search by the reference, the transaction number or
the client's name (the name also finds their other bookings).

| ID | Reference | Client (user) | Action / status | Station | Created (Manila) | Payment (transaction number) | Acting users in the timeline |
| --- | --- | --- | --- | --- | --- | --- | --- |
| KT01 | `QSPS-260615-MB27A6` | Ana Demo Reyes (`client.verified@example.test`) | Booked, paid, certificate issued: Completed | Manila | 2026-06-15 09:12 | GCash succeeded `GC-260615-31K56DBT` | client; `processing.mnl` (check-in, assessment, issue) |
| KT02 | `QSPS-260714-PAV4DY` | Gabriel Demo Santos (`client01`) | Completed (Physical exam, certificate) | Cebu | 2026-07-14 14:37 | Maya succeeded `MY-260714-RVYXXAEN` | client; `processing.mnlceb` |
| KT03 | `QSPS-260818-KQ5B2N` | Hannah Demo Garcia (`client02`) | Refunded (refund settled) | Davao | 2026-08-18 10:05 | Card refunded `CD-260818-PR8US9D0` | client; `sysadmin` (request); `admin2` (approve, settle) |
| KT04 | `QSPS-260922-F27QBZ` | Ivan Demo Mendoza (`client03`) | Completed (Sanitary permit) | Clark | 2026-09-22 16:48 | **Link.Biz** succeeded `LB-260922-VQ1PCMZA` | client; `admin` (processing at Clark) |
| KT05 | `QSPS-261006-3NLY7C` | Joy Demo Bautista (`client04`) | Walk-in, completed | Manila | 2026-10-06 10:18 | Cashier, cash | `processing.mnl` (created); `cashier.mnl` (collected) |
| KT06 | `QSPS-261020-9CJLT6` | Karl Demo Ramos (`client05`) | Cancelled by the client | Manila | 2026-10-20 19:03 | none (pay at the cashier) | client (booked 19:03, cancelled 21 Oct 07:30) |
| KT07 | `QSPS-261110-5JHSBD` | Lea Demo Villanueva (`client06`) | **Rescheduled by the client**, completed | Cebu | 2026-11-10 11:30 | GCash succeeded `GC-261110-91ZJ5284` | client (reschedule 12 Nov 20:15); `processing.mnlceb` |
| KT08 | `QSPS-261124-B8QHCB` | Marco Demo Aquino (`client07`) | **Rescheduled by staff**, paid, **checked in** | Manila | 2026-11-24 07:45 | Link.Biz failed `LB-261124-Z284GYNN`, then card `CD-261124-LANLP48G` | client; `processing.mnl` (reschedule 26 Nov 15:40, check-in) |
| KT09 | `QSPS-261201-XVTSPT` | Nina Demo Castillo (`client08`) | Forfeited (no-show) | Davao | 2026-12-01 13:15 | Maya succeeded `MY-261201-ER3H7WFW` | client; `sysadmin`; `admin2` |
| KT10 | `QSPS-261202-YLHFXQ` | Oscar Demo Flores (`client09`) | Cancelled (hold expired) | Clark | 2026-12-02 22:10 | Link.Biz **pending** `LB-261202-7T707XGS` | client (checkout) |
| KT11 | `QSPS-261203-YP2G7A` | Paula Demo Navarro (`client10`) | Cancelled (hold expired) | Manila | 2026-12-03 21:40 | Card **initiated** `CD-261203-D1LCK6B7` | client (checkout) |
| KT12 | `QSPS-261204-RMNLG7` | Dan Demo Mobile (`client.mobile@example.test`) | Refund requested | Manila | 2026-12-04 08:05 | GCash succeeded `GC-261204-KUVJ4K7X` | client; `sysadmin` (request) |
| KT13 | `QSPS-261105-9U38YW` | Quinn Demo Torres (`client11`) | VIP, completed | Manila | 2026-11-05 08:05 | Cashier, check | `admin` (created); `cashier.mnl` |

The fixed dates were chosen for the December 2026 demo: KT09-KT12 are in
"this month" and "this week" (30 Nov-6 Dec), KT07, KT08 and KT13 in the past
month, the rest one to six months back. Use **From 2026-06-01** to list all
13. As time passes they move into older ranges; the Today, Coverage and
history data keep the recent ranges filled.

**Without the permission:** `cashier.mnl@qsps.local` (Cashier) has no
`reports.transactions:read`: the menu entry is hidden and the API answers 403.
The other cashiers, processing and collecting officers, the module admin and
every client lack it too.

Quick checks: status **Initiated** or **Pending** (payment), channel
**linkbiz**, location **Clark**, From/To today, and Acting user
`cashier.mnl` each give a different, non-empty list.

## Tests

- `pnpm -F @repo/db test`: guard, environment, payment builder and audit-hash specs.
- `SEED_DB_TEST=1 pnpm -F @repo/db test:seed-db`: runs `seed:demo` twice against
  the `DATABASE_URL` database and checks the counts match. CI runs it in the
  backend-e2e job ("Demo seed twice") on its throwaway Postgres.
