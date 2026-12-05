# Demo mode (RON-290)

QSPS is shown to BOQ as a demo before any real payment gateway, bank settlement
file or SMS vendor is connected. Demo mode makes that safe: one explicit switch
turns every simulator on, every simulated record is flagged, and a banner on
every screen says so.

## The switch

| Variable               | Default                                                                 | Meaning                                                                                                     |
| ---------------------- | ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `DEMO_MODE`            | off                                                                     | On only when the value is `true` or `1` (any letter case). Anything else, including unset or empty, is off. |
| `DEMO_BANNER_TEXT`     | "DEMO MODE - payments and messages are simulated. No real money moves." | The banner wording.                                                                                         |
| `DEMO_GATEWAY_SECRET`  | `local-demo-gateway-secret` (public)                                    | Signs the demo gateways' notifications and mock-checkout links.                                             |
| `PAYMENT_FAKE_ENABLED` | off                                                                     | **Deprecated.** Registers the original `fake` gateway only, with a deprecation warning. Use `DEMO_MODE`.    |

The rule is implemented three times, with no shared import, and must stay identical:

- `apps/backend/src/config/demo-mode.ts` (`isDemoModeValue`) — API: gateways, mock checkout, settlement generator, banner endpoint.
- `packages/db/src/seed-guard.ts` — seeding (WT-B).
- `packages/auth/src/demo-mode.ts` (`isDemoMode`) — demo SMS adapter and inbox (WT-D).

Set it per environment (for example in the demo server's environment or as
`DEMO_MODE=true pnpm ...` for one run). It is deliberately not in any committed
`.env` file.

## What it turns on

| Simulator                                                              | With `DEMO_MODE` off                                      | With `DEMO_MODE` on                  |
| ---------------------------------------------------------------------- | --------------------------------------------------------- | ------------------------------------ |
| Fake gateway (`fake`)                                                  | not registered                                            | registered                           |
| Demo gateways (`demo-gcash`, `demo-maya`, `demo-card`, `demo-linkbiz`) | not registered; channels pointing at them are not offered | registered (RON-285, RON-286)        |
| Mock checkout page (`/demo-checkout/...`, `/api/v1/demo/checkout/...`) | 404                                                       | works (RON-285)                      |
| Demo settlement file generator                                         | 404                                                       | works (RON-287)                      |
| Demo SMS inbox                                                         | unavailable                                               | works (WT-D, RON-289)                |
| Banner on web, kiosk and mobile                                        | hidden                                                    | shown (mobile banner: WT-G, RON-271) |

The clients learn whether demo mode is on from the public endpoint
`GET /api/v1/mobile/demo-mode`, which answers
`{ "demoMode": true, "demoBannerText": "..." }` (or `false` and `null`).

## Demo gateways and mock checkout (RON-285)

With `DEMO_MODE` on, four demo gateways are registered next to `fake`:

| Provider code  | Brand             | Transaction number   |
| -------------- | ----------------- | -------------------- |
| `demo-gcash`   | GCash             | `GC-YYMMDD-XXXXXXXX` |
| `demo-maya`    | Maya              | `MY-YYMMDD-XXXXXXXX` |
| `demo-card`    | Credit/Debit Card | `CD-YYMMDD-XXXXXXXX` |
| `demo-linkbiz` | Landbank Link.Biz | `LB-YYMMDD-XXXXXXXX` |

Point a payment channel at one in Payment Channels settings (RON-286 does this
automatically at startup). Paying through it:

1. The API opens a checkout and sends the browser to
   `/demo-checkout/<provider>/<transaction number>?return=...&sig=...`. The link
   is signed with `DEMO_GATEWAY_SECRET`, so the return address cannot be
   swapped for another site.
2. The page shows the brand, the amount, the booking and the transaction
   number, and four buttons: success, failure, cancel and timeout.
3. The chosen outcome is sent as a signed notification (`x-demo-signature`,
   HMAC-SHA256 over the body) through the same code path as a real gateway's
   webhook. Only that notification changes the payment; coming back to the
   site changes nothing.
4. The browser goes back to the payment return page (or the kiosk return
   screen), which shows the result and the transaction number.

| Outcome | Payment     | Booking                              |
| ------- | ----------- | ------------------------------------ |
| success | `succeeded` | Paid, e-Receipt issued               |
| failure | `failed`    | Still waiting for payment; can retry |
| cancel  | `failed`    | Still waiting for payment; can retry |
| timeout | `expired`   | Still waiting for payment; can retry |

- A retry opens a new payment with a new transaction number.
- A repeated notification is dropped (one payment event, one receipt).
- A notification with a wrong signature is stored but changes nothing.
- The transaction number is searchable in cashier search and the transaction
  monitor, and shown on the e-Receipt, the return pages and the sales report.
- Timed-out payments from the last 7 days on bookings still waiting for
  payment are listed on the Payment exceptions screen.
- Refunds of demo payments use the normal refund request flow.

## Channel sync at startup (RON-286)

The seeded channels `gcash`, `maya`, `card` and `linkbiz` (Landbank Link.Biz)
follow the switch each time the API starts (`DemoChannelsSyncService`):

- `DEMO_MODE` on: a channel with no provider, or a `demo-*` one, is pointed
  at its demo gateway (`linkbiz` -> `demo-linkbiz`, and so on) and enabled. A
  channel an administrator already pointed at a real gateway or at `fake` is
  left alone.
- `DEMO_MODE` off: every enabled channel still pointing at a `demo-*` gateway
  is disabled. The provider code is kept, so turning demo mode back on
  restores it. It is not offered at checkout in either case, because the
  demo gateway is not registered.
- Each change is audited as a System action (domain
  `payments.demo-channel-sync`, actions `payment_channel.demo_link` and
  `payment_channel.demo_disable`). It does not go through change approval
  (ADM-10): it follows the deployment's switch, not a person's request.

## Flagged data

- `payments.is_simulated` (boolean, not null, default false). Set from the
  provider when a payment is created; the migration `demo_simulated_flags`
  backfills `true` for every existing payment whose `provider_code` is `fake`
  or starts with `demo-`.
- Settlement batches and lines carry their own `is_simulated` (RON-287).
- Shown as **Demo** on: the checkout channel list, the payment return page, the
  e-Receipt PDF ("DEMO RECEIPT - SIMULATED PAYMENT, NO REAL MONEY WAS PAID",
  status "PAID (DEMO)"), the public receipt verification answer, cashier search,
  the transaction monitor, the sales report and its exports, and the payment
  channels settings screen.
- Reports can exclude them: the sales report and the transaction monitor take
  `simulated=exclude` (or `only`); the default includes everything.

## Production

`DEMO_MODE=true` with `NODE_ENV=production` logs, at startup:

> DEMO_MODE is ON while NODE_ENV=production. Simulated payment gateways, ... This must be turned off before a real go-live (see docs/demo/DEMO-MODE.md, go-live checklist).

and the server still starts. This is intentional (see the decision note).

## Go-live checklist (switching demo mode off)

Before real clients pay real money:

1. Unset `DEMO_MODE` (and `PAYMENT_FAKE_ENABLED`) in the production environment. Restart the API.
2. Confirm the startup log has no "DEMO_MODE is ON" line and `GET /api/v1/mobile/demo-mode` answers `"demoMode": false`.
3. Confirm the banner is gone on web, kiosk and the mobile app.
4. In Payment Channels settings, point every channel at a real provider or disable it. A channel still pointing at `fake` or `demo-*` is not offered while demo mode is off, but should not be left that way.
5. Confirm `GET /api/v1/demo/...` routes answer 404.
6. Decide what to do with demo records: either start from a fresh database, or keep them. Kept records stay flagged `is_simulated = true`; run finance reports with `simulated=exclude`.
7. Make sure the seed guard refuses `db:seed:demo` in production with demo mode off (WT-B).
8. Rotate `FAKE_PAYMENT_SECRET` and `DEMO_GATEWAY_SECRET` away from their public defaults or remove them.
9. Connect the real integrations deferred for the demo: RON-240 (GCash/Maya/card), RON-241 (Landbank), RON-242 (settlement files), RON-247 (SMS vendor).

## Decision note (5 December 2026)

- The system is prepared for a demo presentation. Real integrations are
  deferred; simulated providers sit behind the same interfaces
  (`PaymentProvider`, the settlement parser, the SMS adapter), so a real
  implementation replaces a simulator without touching the rest.
- One explicit switch, `DEMO_MODE`, turns all simulators on. Off by default.
- It is not a hard production block: a demo server may run with
  `NODE_ENV=production` for realistic performance, so the API logs a loud
  warning instead of refusing to start. The banner and the `is_simulated` flag
  keep demo data visibly separate.
- Seed and dummy data are allowed in dev, staging and demo
  (`DEMO_MODE=true`); seeding stays refused for a real production go-live.
- The mobile app is not published to the stores; store-flavour builds are out of scope.
