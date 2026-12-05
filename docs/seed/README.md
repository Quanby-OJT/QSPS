# Demo seed data (RON-280 to RON-283)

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

| Variable                | Needed | Meaning                                                                                                      |
| ----------------------- | ------ | ------------------------------------------------------------------------------------------------------------ |
| `DATABASE_URL`          | yes    | The database to seed. Must be local unless `ALLOW_REMOTE_SEED=true`.                                         |
| `SEED_DEFAULT_PASSWORD` | yes\*  | Password of **every** seeded account. Never printed, never defaulted. \*Falls back to `SEED_ADMIN_PASSWORD`. |
| `DEMO_MODE`             | no     | `true`/`1` (case ignored) turns the demo on: fake gateway channels incl. linkbiz, production allowed.        |
| `PAYMENT_FAKE_ENABLED`  | no     | Legacy switch: `true` enables the gateway channels on the fake provider (not linkbiz).                       |
| `ALLOW_REMOTE_SEED`     | no     | `true` permits a non-local, non-production database.                                                         |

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

Idempotency rules: reference rows are upserted on their natural key; seeded
accounts keep their existing password (to apply a new `SEED_DEFAULT_PASSWORD`,
run `pnpm -F @repo/db exec tsx src/seed/demo-seed.ts --force-password`, or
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
| Payment channels | Off: left as they are (all disabled). `PAYMENT_FAKE_ENABLED=true`: GCash, Maya and card enabled on the fake provider with demo fees. `DEMO_MODE=true`: the same plus Link.Biz. BancNet, GrabPay and 7-Eleven stay disabled. The cashier (onsite) channel is always available.                                                                                            | R057, R060       |
| Kiosks           | "Manila lobby kiosk 1" active, "Cebu lobby kiosk" revoked. Their tokens are thrown away: register a new kiosk to use one.                                                                                                                                                                                                                                                | R005             |

Book as a client: Manila, Yellow Fever Vaccination, today or any later weekday.
The next weekday's 09:00 slot is full and the 13:00 slot is disabled.

## Tests

- `pnpm -F @repo/db test`: guard, environment, payment builder and audit-hash specs.
- `SEED_DB_TEST=1 pnpm -F @repo/db test:seed-db`: runs `seed:demo` twice against
  the `DATABASE_URL` database and checks the counts match. CI runs it in the
  backend-e2e job ("Demo seed twice") on its throwaway Postgres.
