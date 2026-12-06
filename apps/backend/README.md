# @repo/backend

NestJS API server with oRPC contracts, Better Auth, and Drizzle ORM.

## Tech Stack

- **Framework**: NestJS
- **API Contracts**: oRPC (type-safe, OpenAPI-generated)
- **Database**: Drizzle ORM + PostgreSQL
- **Auth**: Better Auth
- **Validation**: Zod (via `@repo/contracts`)
- **API Docs**: Scalar (auto-generated from oRPC contracts)

## Structure

```
apps/backend/src/
├── bootstrap.ts             # App creation and startup orchestrator
├── main.ts                  # Entry point
├── app.module.ts            # Root module
├── common/                  # Reusable NestJS modules
│   ├── database/            # Database module, providers
│   ├── decorators/          # Custom decorators
│   ├── filters/             # Global exception filters
│   └── orpc/                # oRPC integration module
├── config/                  # App configuration
│   ├── api-versions.config.ts  # Version registry and contract re-exports
│   ├── app.config.ts           # CORS, body parser, graceful shutdown
│   ├── auth.config.ts          # Better Auth middleware and routes
│   ├── env.config.ts           # Environment validation
│   └── swagger.config.ts       # OpenAPI doc generation (Scalar)
├── modules/                 # Feature modules by API version
│   └── v1/
│       ├── v1.module.ts
│       ├── health/
│       │   ├── health.module.ts
│       │   ├── health.controller.ts
│       │   └── health.service.ts
│       └── examples/
│           └── todos/
│               ├── todos.module.ts
│               ├── todos.controller.ts
│               ├── todos.service.ts
│               └── todos.controller.spec.ts
└── utils/                   # Pure utility functions
    └── openapi.ts
```

## Development

```bash
# From monorepo root
pnpm dev:backend

# Or directly
pnpm --filter @repo/backend dev
```

Runs on [http://localhost:3000](http://localhost:3000)

## Run Production Entry Point Locally

Use this when you want local behavior that matches the container entrypoint (`node dist/main.js`):

```bash
# From monorepo root
pnpm build
pnpm --filter @repo/backend start
```

Why this flow: it ensures dependent workspace packages are built before backend starts.

## Environment Variables

### Server

| Variable       | Required | Default       | Description                     |
| -------------- | -------- | ------------- | ------------------------------- |
| `NODE_ENV`     | No       | `development` | Runtime environment             |
| `PORT`         | No       | `3000`        | Server port                     |
| `CORS_ORIGINS` | Yes      | —             | Comma-separated CORS origins    |

### Database

| Variable       | Required | Default | Description                  |
| -------------- | -------- | ------- | ---------------------------- |
| `DATABASE_URL` | Yes      | —       | PostgreSQL connection string |

### Authentication

| Variable                      | Required | Default | Description                          |
| ----------------------------- | -------- | ------- | ------------------------------------ |
| `BETTER_AUTH_SECRET`          | Yes      | —       | Auth secret key                      |
| `BETTER_AUTH_TRUSTED_ORIGINS` | Yes      | —       | Comma-separated trusted origins      |
| `BETTER_AUTH_COOKIE_DOMAIN`   | No       | —       | Cross-subdomain cookie domain        |

### OAuth (Google)

| Variable               | Required | Default | Description             |
| ---------------------- | -------- | ------- | ----------------------- |
| `GOOGLE_CLIENT_ID`     | No       | —       | Google OAuth client ID  |
| `GOOGLE_CLIENT_SECRET` | No       | —       | Google OAuth client secret |

### Rate Limiting

| Variable                | Required | Default | Description                                        |
| ----------------------- | -------- | ------- | -------------------------------------------------- |
| `THROTTLE_TTL`          | No       | `60000` | Window (ms) for the default limiter                |
| `THROTTLE_LIMIT`        | No       | `100`   | Max requests per window (default limiter)          |
| `THROTTLE_STRICT_TTL`   | No       | `60000` | Window (ms) for the strict limiter                 |
| `THROTTLE_STRICT_LIMIT` | No       | `10`    | Max requests per window (strict limiter)           |
| `TRUST_PROXY`           | No       | `1`     | Trusted proxy hops. `1` is one hop: nginx locally (it sets `X-Forwarded-For`); production's load balancer appends `X-Forwarded-For`. Staging is EC2 plus an Elastic IP; host Nginx on the instance is the single hop, and health is checked on the host over SSH |

### Auth Rate Limiting (Better Auth)

| Variable                 | Required | Default | Description                          |
| ------------------------ | -------- | ------- | ------------------------------------ |
| `AUTH_RATE_LIMIT_WINDOW` | No       | `60`    | Rate-limit window in seconds         |
| `AUTH_RATE_LIMIT_MAX`    | No       | `10`    | Max auth requests per window         |

### Logging

| Variable    | Required | Default | Description                                          |
| ----------- | -------- | ------- | ---------------------------------------------------- |
| `LOG_LEVEL` | No       | `info`  | Pino level: fatal/error/warn/info/debug/trace        |

### API Docs

| Variable          | Required | Default            | Description                                            |
| ----------------- | -------- | ------------------ | ----------------------------------------------------- |
| `ENABLE_API_DOCS` | No       | on in development (unset NODE_ENV counts as development); off otherwise | Shared with `@repo/auth`. Explicit true/false or 1/0 wins |

### Email / SMTP

| Variable      | Required | Default                             | Description                                       |
| ------------- | -------- | ----------------------------------- | ------------------------------------------------- |
| `SMTP_HOST`   | No       | — (dev console transport)           | Leave unset to print emails to stdout             |
| `SMTP_PORT`   | No       | `587`                               | SMTP submission port                              |
| `SMTP_USER`   | No       | —                                   | SMTP username                                     |
| `SMTP_PASS`   | No       | —                                   | SMTP password                                     |
| `SMTP_SECURE` | No       | `false`                             | `true` for port 465 (TLS), `false` for STARTTLS   |
| `MAIL_FROM`   | No       | `"Dev Mailer" <no-reply@localhost>` | Sender address shown in emails                    |
| `APP_WEB_URL` | No       | `http://localhost:3001`             | Base URL for email links (verify/reset)           |

### Email Verification

| Variable                      | Required | Default | Description                                    |
| ----------------------------- | -------- | ------- | ---------------------------------------------- |
| `EMAIL_VERIFICATION_ENABLED`  | No       | `true`  | Send verification emails on signup             |
| `EMAIL_VERIFICATION_REQUIRED` | No       | `true`  | Refuse sign-in until the email is verified (PRD decision) |

### Push notifications

| Variable           | Required | Default | Description |
| ------------------ | -------- | ------- | ----------- |
| `PUSH_PROVIDER`    | No       | — (dev: logged, not sent; production: not sent) | `socket` sends push over Socket.IO to the open app; `fcm` sends through Firebase Cloud Messaging |
| `FCM_PROJECT_ID`, `FCM_CLIENT_EMAIL`, `FCM_PRIVATE_KEY` | With `fcm` | — | Firebase service account fields |

See `.env.example` for reference.

## Features

### Rate Limiting

- Two named throttlers: `default` (all routes, `THROTTLE_TTL`/`THROTTLE_LIMIT`) and `strict` (mutating routes decorated with `@StrictThrottle()`, `THROTTLE_STRICT_TTL`/`THROTTLE_STRICT_LIMIT`).
- Throttler storage is Redis when `REDIS_URL` is set (`ResilientThrottlerStorage`: shared across instances, fail-open) and in-memory otherwise (per instance, reset on restart).
- `TRUST_PROXY` (default `1`) is the hop count Express uses to read the client address from `X-Forwarded-For`. Local / dev is nginx, which sets the header to `$remote_addr`. Production is the load balancer, which appends the address it saw. Staging is EC2 plus an Elastic IP. Host Nginx on the instance (80/443) is the one trusted hop and proxies to `127.0.0.1:3000` and `127.0.0.1:3001`; it appends the address it saw onto `X-Forwarded-For`, so `TRUST_PROXY=1` keeps that entry. The app ports are not opened in the security group, and the deploy checks health on the host over SSH. `BACKEND_BIND_ADDRESS` stays unset on staging. The deployed compose files publish backend port 3000 as `${BACKEND_BIND_ADDRESS:-0.0.0.0}`. On production, the variable is the instance private IPv4, set outside this repo. On EC2 the Elastic IP is translated 1:1 to the private IPv4, so binding to the private address only limits the host-side publish to that one interface. On production, direct access must be blocked by a security group that allows port 3000 only from the load balancer's security group, and that group is managed outside this repo. Set that variable on production only.
- Auth routes (`/api/v*/auth/*`) are throttled by Better Auth's built-in `rateLimit` (`AUTH_RATE_LIMIT_WINDOW`/`AUTH_RATE_LIMIT_MAX`, default `10` per `60` seconds), not the NestJS throttler.

### Transactional Email

- When `SMTP_HOST` is **not set** (default for a fresh clone), a dev console transport is used: emails are serialised to JSON and printed to stdout — no real SMTP needed, the app boots and "sends" without any mail server.
- When `SMTP_HOST` is set, a real nodemailer SMTP transport is used with the configured credentials.
- `EMAIL_VERIFICATION_ENABLED=true` (default): verification emails are sent on signup. `EMAIL_VERIFICATION_REQUIRED=true` (default, PRD decision): users cannot sign in until they verify, and requiring verification forces sending on. Set `EMAIL_VERIFICATION_REQUIRED=false` only for local development; the default is guarded by `packages/auth/src/email-verification-env.spec.ts`.
- Password-reset emails are always sent when requested (no separate flag).
- Email links point to `APP_WEB_URL/verify-email?token=…` and `APP_WEB_URL/reset-password?token=…`.

### Structured Logging & Request ID

- Uses `nestjs-pino` backed by `pino`. In development (`NODE_ENV=development`), output is pretty-printed via `pino-pretty`. In production, output is newline-delimited JSON.
- `LOG_LEVEL` controls verbosity (default `info`).
- Every request receives a correlation id (`X-Request-Id`). Inbound `X-Request-Id` headers are honoured for distributed tracing; otherwise a UUID is generated. The id is echoed on the response header.
- Sensitive fields are redacted from logs: `req.headers.authorization`, `req.headers.cookie`, `res.headers['set-cookie']`, `req.body.password`.

### API Docs (Scalar)

- Interactive Scalar UI at `/api/v1/docs`, raw OpenAPI spec at `/api/v1/spec.json`, Better Auth schema at `/api/v1/auth/open-api`, and the Better Auth reference at `/api/v1/auth/reference`.
- **Default behaviour:** docs and the auth reference follow one rule, shared with `@repo/auth`: **on** when `NODE_ENV` is `development` or unset, **off** in test and production. Whenever docs are on, the spec includes the `/v1/auth/*` paths.
- Override with `ENABLE_API_DOCS=true` (enable in any environment) or `ENABLE_API_DOCS=false` (disable in any environment).
- The docs page sends its own Content-Security-Policy and loads a pinned Scalar bundle with subresource integrity. Every other response keeps the API policy.
- When disabled, `/api/v1/docs`, `/api/v1/spec.json`, `/api/v1/auth/open-api`, and `/api/v1/auth/reference` are not served.

### Realtime notifications (Socket.IO)

Set `PUSH_PROVIDER=socket` to deliver push notifications over Socket.IO instead of Firebase.

- **Mobile build:** build the app with `--dart-define=REALTIME_NOTIFICATIONS=true` (off by default, like the Firebase, Sentry and PostHog defines).
- **Endpoint:** namespace `/realtime`, transport path `/api/socket.io` (inside `/api/`, so the existing proxy rule serves it). Browser origins are limited to `CORS_ORIGINS`; the phone app sends no Origin.
- **Authentication:** the handshake must carry a valid Better Auth session: the session cookie the mobile app already sends to the API (an `Authorization` header also works). Without one the connection is refused with `unauthorized`. A socket is disconnected when its session expires.
- **Rooms:** each socket joins `user:<userId>`. A notification goes to that room only, so it reaches every app the user has open and nobody else.
- **Event:** `notification` with `{ title, body, template, data }`. `data` is the same deep-link data an FCM push carries (`template`, `referenceNumber`, `bookingId`, `paymentId`), so the app opens the same screen.
- **What queues a push:** unchanged. A push row is queued only for a client with a registered device (`/me/device-tokens`). The app registers an install id there while push is on, and removes it when push is turned off or on sign-out, so the on/off setting works as before.
- **Delivered or not:** the worker emits once per push row. If at least one of the user's apps is connected, the row is `sent`. If none is connected, the row is `failed` at once, like a client with no phone registered; it is not retried or sent later. Device tokens are not contacted in this mode.
- **Limitation:** delivery works only while the app is open and connected (foreground, or background while the operating system keeps it running). **A closed app does not receive notifications.** That needs FCM/APNs, which is out of scope for the demo.
- **Scaling:** rooms live in the backend process. One instance works as is. Several instances need a shared Socket.IO adapter (for example Redis) and sticky sessions for the polling transport. The bundled Nginx configs (`nginx/nginx.conf`, `nginx/nginx.dev.conf`) have a `location /api/socket.io/` with the `Upgrade`/`Connection` headers, so clients move from long-polling to a WebSocket; `/api/` itself is unchanged. Any other proxy in front of the backend (the staging host Nginx, the production load balancer, both outside this repo) needs the same upgrade handling for that path; without it clients stay on HTTP long-polling, which still works.

## API Endpoints

- **Health**: `GET /api/v1/health` — Returns server status and database connectivity
- **Docs**: `GET /api/v1/docs` — Interactive API documentation (Scalar)
- **OpenAPI Spec**: `GET /api/v1/spec.json` — Raw OpenAPI JSON

## E2E tests

`pnpm test:e2e` boots the real API and signs in as the seeded admin
(`admin@turbo-template.local`). From the repo root, before the first run:

1. `apps/backend/.env` and `packages/db/.env` exist (copied from the examples) and their `DATABASE_URL` values are the same local database.
2. `BETTER_AUTH_SECRET` in `apps/backend/.env` is a generated secret, not the example placeholder.
3. `SEED_ADMIN_PASSWORD` is set in `packages/db/.env` only. The suite loads that file. Do not copy the password into `apps/backend/.env`. `E2E_ADMIN_PASSWORD` is an optional explicit override; there is no default password.
4. `pnpm db:seed` has been run. A later seed does not rotate a password already stored. When the stored password was random or differs from `SEED_ADMIN_PASSWORD`, run `pnpm db:seed -- --force-password`.

From the repo root: `pnpm -F @repo/backend test:e2e`.

## Scripts

| Command         | Description                                                                 |
| --------------- | --------------------------------------------------------------------------- |
| `pnpm dev`      | Start in watch mode                                                         |
| `pnpm build`    | Build for production                                                        |
| `pnpm start`    | Start production build                                                      |
| `pnpm test`     | Run unit tests                                                              |
| `pnpm test:e2e` | Run e2e tests (needs `pnpm db:seed` and `SEED_ADMIN_PASSWORD`; see above)  |
| `pnpm test:cov` | Run tests with coverage                                                     |

## Change approvals (ADM-10)

Major configuration changes (service fees, policy values, role permissions, payment channels) are held in `change_requests` until a holder of `settings.changes:approve` approves them. Routes are under `/v1/settings/change-requests` and `/v1/settings/change-approval`; every route needs `settings.changes:approve`.

**Two approvers are required (R209, RON-254).** Nobody may approve their own request (403, audited as `own_request`), so every environment needs **at least two active approvers**, normally two Super Admins. With one, held changes can never be approved. `GET /v1/settings/change-approval/approvers` returns `{ approverCount, minimum: 2, belowMinimum }`, and the admin dashboard shows a warning while `belowMinimum` is true. Approval is checked when a request is decided, so requests made while only one approver existed can be approved once a second approver is added. To add one, see "First Super Admin" in the root README.

**Switching approval off is itself held (R209, R047, RON-253).** `PUT /v1/settings/change-approval` with `required: false` creates an `approval_setting` change request; approval stays on until a different approver approves it. Switching approval back on (`required: true`) applies at once, because it only makes changes stricter.

## Payments (PAY-1)

Every payment gateway sits behind the `PaymentProvider` interface in
`src/modules/v1/payments/providers/payment-provider.ts`. One folder per
gateway under `providers/<gateway-code>/`; nothing outside that folder may
import it (ESLint enforces this), except `provider-registry.ts`.

**Adding a gateway:** create `providers/<code>/`, implement `PaymentProvider`
from the gateway's merchant integration guide, add a spec that calls
`describePaymentProviderContract` (see `providers/fake/fake.provider.spec.ts`),
and register it in `buildPaymentProviders()`.

**Notifications** arrive at `POST /api/v1/payments/notifications/{code}`.
The route is public (gateways have no session); trust comes only from the
signature over the raw body. Every notification is stored in
`payment_events` before it is checked.

**Local testing with the fake gateway**: set `DEMO_MODE=true` (or the deprecated
`PAYMENT_FAKE_ENABLED=true`) in `apps/backend/.env` and restart the backend. The
fake gateway is off by default; see "Demo mode (RON-290)" below. Then pay a booking with channel `fake`. You land on
`/payments/return?paymentId=…`, which shows "Confirming payment" until a
notification arrives. Find the payment's `provider_reference` and
`amount_centavos` in the `payments` table, then send a signed success
notification (PowerShell):

```powershell
$secret = "local-fake-payment-secret"   # FAKE_PAYMENT_SECRET
$body = '{"eventId":"evt-local-1","reference":"fake_1_0123456789ab","status":"succeeded","amountCentavos":150000}'
$hmac = [System.Security.Cryptography.HMACSHA256]::new([Text.Encoding]::UTF8.GetBytes($secret))
$signature = -join ($hmac.ComputeHash([Text.Encoding]::UTF8.GetBytes($body)) | ForEach-Object { $_.ToString("x2") })
Invoke-RestMethod -Method Post -Uri "http://localhost:3000/api/v1/payments/notifications/fake" -ContentType "application/json" -Headers @{ "x-fake-signature" = $signature } -Body $body
```

Sending the same body again changes nothing (duplicate). Changing the amount or
the signature stores the event, changes nothing, and logs
`payments.notification.alert`.

## e-Receipts (PAY-2)

`PaymentService.confirm` creates one row in `receipts` in the same transaction
that marks a Payment `succeeded`. Receipts are never stored as files:

- `GET /api/v1/payments/{paymentId}/receipt` renders the PDF on demand for the
  client who owns the Booking (`bookings.own:read`); anyone else gets 404.
- `GET /api/v1/receipts/verify/{token}` is public and returns only the receipt
  number, amount, issue date and status. The web page
  `/receipts/verify/{token}` shows it; the PDF's QR code links there.

`PdfService` (`src/common/pdf/`) renders PDFs with `pdfkit` and QR codes with
`qrcode`; the certificates epic reuses it.

### Local SMS testing (NTF-2)

Run `node --env-file=.env scripts/dev-sms-catcher.mjs` from `apps/backend`
after setting the following **local** environment values. Restart the backend
after editing `.env`.

```env
SMS_PROVIDER=http
SMS_API_URL=http://127.0.0.1:8026/send
SMS_API_TOKEN=local-test-token
SMS_SENDER_NAME=BOQ
```

Open `http://127.0.0.1:8026` to inspect the development-only SMS inbox. Use
fictional test numbers. It never forwards SMS and expires messages in memory.
In the Account page, verify a mobile number, enable SMS booking notifications,
and (after enrolling AUTH-2) select SMS for sign-in codes. A real contracted
HTTPS gateway must implement the adapter's `{to, from, text}` JSON contract;
the registered BOQ sender and token are deployment settings. No provider is
enabled by default, and real delivery cannot be claimed until it is configured.

#### Demo SMS inbox (RON-289, demo only)

With `DEMO_MODE=true` (or `1`, any case) every SMS goes to the
`demo_sms_messages` table instead of a gateway, even when `SMS_PROVIDER` is
set: mobile verification codes, SMS sign-in codes, and the booking confirmed,
payment received (e-receipt notice) and booking cancelled texts. Each message
shows the `SMS_SENDER_NAME` mask (`QSPS` when it is unset or not a valid mask)
and is labelled **Demo**; nothing is sent to a phone. The NTF-2 send limit
(`sms_code_limits`, 3 codes per number and per account in 15 minutes) still
applies.

Read them at **Demo SMS inbox** (`/demo-sms` on the web, in its own **Demo**
sidebar block) or `GET /api/v1/demo/sms?recipient=09171234567`. The route needs
`users.roles:manage` and exists only while `DEMO_MODE` is on; otherwise it
answers 404. Set `DEMO_MODE` for the demo run only, for example
`DEMO_MODE=true pnpm dev`; do not commit it to `.env`. With `DEMO_MODE` off,
the HTTP adapter above is the only one, and without it SMS stays disabled.

## Service questionnaires (FRM-1)

`FormsModule` (`src/modules/v1/forms`) manages the questionnaire a client answers for each Service (TOR §VIII.3). Every route needs `forms.templates:manage` (403 and a denied audit entry without it) and works inside the caller's Scope by Service Category.

| Route                                           | What it does                                                                                         |
| ----------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `GET /v1/forms/services`                        | Services in Scope with their published and draft version                                             |
| `GET /v1/forms/services/{serviceId}/templates`  | Every version of one Service's form, newest first                                                    |
| `GET /v1/forms/templates/{templateId}`          | One version with its questions                                                                       |
| `POST /v1/forms/services/{serviceId}/draft`     | The Service's draft; created (copying the published questions) when there is none                    |
| `PUT /v1/forms/templates/{templateId}/fields`   | Replace a draft's questions. On a published version, creates the next version as a draft instead     |
| `POST /v1/forms/templates/{templateId}/publish` | Publish a draft; the previous published version is retired and kept                                  |
| `PATCH /v1/forms/templates/{templateId}/active` | Disable or re-enable a published or retired version                                                  |
| `DELETE /v1/forms/templates/{templateId}`       | Delete a version with no submissions; one with submissions answers 409 with `{ submissionCount, canDisable }` |

Question types: `text`, `number`, `date`, `single_choice`, `multiple_choice`, `yes_no`, `file`. The field schema lives in `packages/contracts` (`FormFieldInputSchema`) so web, mobile and the API apply the same rules. Audit actions: `form_template.version.create`, `form_template.fields.update`, `form_template.publish`, `form_template.enable`, `form_template.disable`, `form_template.delete` (questions only; never answers).

`form_submissions` is created here so the version and delete rules can count answers; FRM-2 writes the rows.

## Payment channels and convenience fees (PAY-5)

`payment_channels` holds each channel (GCash, Maya, Link.Biz, …), the
`PaymentProvider` that serves it, and its convenience fee: a fixed amount plus a
percentage (basis points) of the Service fees. Administrators with
`settings.payment-channels:manage` edit them at **Administration → Payment
Channels** (`GET`/`PUT /api/v1/settings/payment-channels`).

- **Routing:** `PaymentService.create` reads the channel on every payment, so
  switching a channel to another provider applies to the next payment with no
  deployment. Only providers registered in `provider-registry.ts` can be chosen.
- **Fees:** `chargeFor()` in `convenience-fee.ts` is the only fee calculation.
  Checkout (`GET /api/v1/payments/checkout/{bookingId}/channels`) shows its
  result, `PaymentService.create` charges and stores it, and the e-Receipt
  prints the stored figures.
- **Local testing:** with `PAYMENT_FAKE_ENABLED=true`, configure a channel
  (for example GCash) with provider `fake` and enable it.

## Onsite payments at the cashier (PAY-4)

The cashier screen (`/cashier` in the web app) finds a client's booking and records an in-person payment (TOR §VIII.1). Every route needs `payments.onsite:collect` (Cashier, Collecting Officer): RbacGuard answers 403 and audits the denial without it. Bookings are visible when at least one of their Services is in the caller's Scope; anything else answers 404 and the denial is audited (`scope.check`).

| Route | What it does |
| --- | --- |
| `GET /v1/cashier/bookings?q=` | By Reference Number (typed, or scanned from the booking QR by a handheld scanner or the camera), client email, or part of the name. Unpaid bookings first, each with its fee breakdown |
| `GET /v1/cashier/bookings/{bookingId}` | One booking |
| `POST /v1/cashier/bookings/{bookingId}/collect` | `{ tenderType: cash \| card \| check, amountDueCentavos, amountReceivedCentavos }`. Needs an `Idempotency-Key`. A paid or cancelled booking answers 409 with its status; a changed total answers 409 too |
| `GET /v1/cashier/payments/{paymentId}/receipt?layout=a4\|passbook` | Print or reprint the e-Receipt, on A4 or the A6 passbook-printer page |

`collect` runs `PaymentService.collectOnsite`: in one transaction it locks the Booking, creates a Payment with provider `onsite`, `collected_by` = the cashier and `tender_type`, and confirms it through the same `confirm` online payments use (Booking `paid`, e-Receipt issued, `payment.collect_onsite` audited with the amount received and change). Onsite payments have no convenience fee. The `onsite` provider is always registered, accepts no notifications, and can never be chosen for a Payment Channel.

The cashier routes read client names and emails but never change client data or schedules (Annex A); the Cashier role holds no `users.*`, `schedules.*` or `settings.*` keys.

## Stuck and late payments (PAY-6)

`PaymentReconciliationService` (`src/common/maintenance/`, every 5 minutes) calls `PaymentService.reconcilePending`. It asks the provider (`queryStatus`) about every Payment still `pending` that has not been heard from for `PAYMENT_REQUERY_MINUTES` (10), oldest first, 50 a run, and outside any transaction:

| Provider answer | What happens |
| --- | --- |
| succeeded, right amount | `PaymentService.confirm`, the same path as a notification (Booking paid, or flagged for review) |
| failed / expired | the Payment moves there (audited, no actor) |
| still pending | `updated_at` is touched: asked again in 10 minutes, and its Booking keeps waiting |
| succeeded, wrong amount | nothing changes; logged as an `amount_mismatch` alert |

Deferral rule (BKG-2 expiry): an unpaid Booking is not expired while it has an `initiated`/`pending` Payment updated in the last 60 minutes and started in the last 24 hours. The same rule stops the client cancelling it.

Exceptions: a success for a Booking that was already closed is a **late payment** (`needs_review`, Booking stays cancelled, client gets a receipt and "BOQ will contact you"); a second success for a paid Booking is a **duplicate** (`needs_review`, no second receipt, client told BOQ will contact them).

| Route | Permission | What it does |
| --- | --- | --- |
| `GET /v1/payment-exceptions` | `payments.transactions:read` | Open exceptions at the caller's Locations |
| `POST /v1/payment-exceptions/{paymentId}/resolve` | `bookings.all:override` | `{ resolution: rebooked \| refund_requested, note, rebookedReferenceNumber? }`. Records how, why, who and when on the Payment; `refund_requested` opens a `refund_requests` row (PAY-7 decides it). Audited as `payment.review.resolve` without the note. Once per Payment |

## Payment kiosks (PAY-9)

`KioskService` (`src/modules/v1/payments/`) runs the self-service kiosk at `/kiosk` in the web app. A kiosk is a browser registered by payment administrators; it holds a device token, not a user session.

| Route | Who | What it does |
| --- | --- | --- |
| `GET /v1/settings/kiosks` | `settings.payment-channels:manage` | Registered kiosks |
| `POST /v1/settings/kiosks` | `settings.payment-channels:manage` | `{ name, locationId }`: registers a kiosk and returns its device token once (only the SHA-256 hash is stored) |
| `POST /v1/settings/kiosks/{id}/revoke` | `settings.payment-channels:manage` | The kiosk is refused from its next request |
| `POST /v1/kiosk/device` | device token | The kiosk's name and Location; 401 when unregistered or revoked |
| `POST /v1/kiosk/lookup` | device token + Reference Number + birth date | The `pending_payment` Booking with each channel's total; any mismatch is the same 404, audited. Strict throttle |
| `POST /v1/kiosk/payments` | same proof + `channelCode` | `PaymentService.create` for the Booking's owner, returning to `/kiosk/return`. Strict throttle |
| `POST /v1/kiosk/payments/status` | same proof + `paymentId` | Polled by the return screen |
| `POST /v1/kiosk/receipt` | same proof + `paymentId` | The e-Receipt PDF to print. Strict throttle |

Confirmation is the normal signed provider notification (Flow C); the kiosk's return never changes anything. Locally, register a kiosk at **Administration → Kiosks**, open the setup link in another browser, and complete a fake payment with a signed notification as in the PAY-1 notes.

## Refunds and forfeitures (PAY-7)

`RefundRequestService` (`src/modules/v1/payments/`) tracks Refund Requests; the money itself moves outside QSPS (TOR VIII.3, PRD D13). Booking moves go through `BookingService.moveForRefund`, the Payment move through `PaymentService.markRefunded`, each audited in the same transaction.

| Route | Permission | What it does |
| --- | --- | --- |
| `GET /v1/refund-requests?status=` | `payments.transactions:read` | Requests at the caller's Locations, newest first |
| `POST /v1/refund-requests` | `payments.refunds:request` | `{ referenceNumber, kind: refund \| forfeiture, reason }` against a `paid` Booking. A refund must be within `payment.refund_window_days` of payment and moves the Booking to `refund_requested`; a forfeiture needs `payment.forfeit_on_no_show` on and every item `no_show`. One open request per Booking |
| `POST /v1/refund-requests/{id}/decide` | `payments.refunds:approve` | `{ decision: approve \| reject, note? }` (note required to reject). An approved forfeiture makes the Booking `forfeited`; a rejected refund makes it `paid` again |
| `POST /v1/refund-requests/{id}/settle` | `payments.refunds:approve` | `{ settlementReference }` for an approved refund: Payment and Booking `refunded`, places released, client notified (`refund_settled`) |

Segregation of duties: the user who filed a request gets 403 (audited, reason `segregation_of_duties`) when they try to decide or settle it. A refund opened from a payment exception (PAY-6) refunds that Payment only and leaves the Booking as it is. The screen is `/refunds` in the admin portal.

## Daily closing and deposits (PAY-10)

`CollectionReportService` (`src/modules/v1/payments/`) keeps the daily Report of Collections and Deposits (TOR VIII.1-3, PRD A5). An onsite Payment belongs to the Manila date of its Receipt and the Location of its Booking's first item; closing a day locks those Payments into the report (`payments.collection_report_id`).

| Route | Permission | What it does |
| --- | --- | --- |
| `GET /v1/my-collections/days/open` | `payments.onsite:collect` | The caller's days not closed yet, with totals by tender and an `overdue` flag |
| `GET /v1/my-collections?status=` | `payments.onsite:collect` | The caller's reports |
| `POST /v1/my-collections` | `payments.onsite:collect` | `{ businessDate, locationId }`: closes the day (not a future day, Location in Scope). Closing again adds later collections while the report is not verified. Strict throttle |
| `GET /v1/my-collections/{id}` | `payments.onsite:collect` | One of the caller's reports: receipts in sequence, totals, deposits |
| `POST /v1/my-collections/slips` | `payments.onsite:collect` | Multipart `file`: the deposit slip (JPG, PNG or PDF, 5 MB). Returns `slipKey`. Strict throttle |
| `POST /v1/my-collections/{id}/deposits` | `payments.onsite:collect` | `{ bank, depositedOn, reference, amountCentavos, slipKey }`. Strict throttle |
| `GET /v1/my-collections/{id}/export?format=pdf\|xlsx` | `payments.onsite:collect` | The report as PDF or Excel |
| `GET /v1/my-collections/{id}/deposits/{depositId}/slip` | `payments.onsite:collect` | The slip file |
| `GET /v1/collection-reports?status=` | `payments.deposits:verify` | Reports and open days at the caller's Locations |
| `GET /v1/collection-reports/{id}` | `payments.deposits:verify` | One report (404, audited, outside Scope) |
| `POST /v1/collection-reports/{id}/verify` | `payments.deposits:verify` | Verifies a closed report with at least one deposit |
| `GET /v1/collection-reports/{id}/export`, `.../deposits/{depositId}/slip` | `payments.deposits:verify` | As above |

Segregation of duties: the collector gets 403 (audited, reason `segregation_of_duties`) when they try to verify their own report. A day still open after the next working day (weekends skipped) is overdue. The screens are `/my-collections` (Cashier and Collecting Officer) and `/collection-reports` (Module Admin) in the admin portal.

## Demo mode (RON-290)

One switch, `DEMO_MODE`, turns every simulator on. It is on only when the value is `true` or `1` (any letter case, surrounding spaces ignored) and off by default. The rule lives once in `@repo/contracts/demo-mode` (`isDemoModeValue`); the API, the seed guard (`packages/db`) and the demo SMS adapter (`packages/auth`) all delegate to it.

| `DEMO_MODE` | What happens |
| --- | --- |
| off (unset) | No simulator is registered: no channel can route to the fake or `demo-*` gateways, the mock checkout and demo tools answer 404, and no banner shows. |
| on | The fake and demo gateways are registered, the mock checkout and the demo settlement tools work, and `GET /api/v1/mobile/demo-mode` returns `{ demoMode: true, demoBannerText }`, which web, kiosk and mobile show as a banner. |
| on, with `NODE_ENV=production` | Same as on, plus a loud startup warning. It is an explicit switch, not a hard block. |

Every payment taken through a simulator is stored with `payments.is_simulated = true` and shown as Demo on receipts (PDF and verification page), the cashier screen, the transaction monitor and the sales report. Reports take `simulated=exclude` (or `only`) to leave demo payments out. `PAYMENT_FAKE_ENABLED` is deprecated: it still registers the original `fake` gateway only, and logs a deprecation warning.

Optional: `DEMO_BANNER_TEXT` (banner wording) and `DEMO_GATEWAY_SECRET` (signs demo notifications and mock-checkout links; public default). The go-live checklist and the decision note are in `docs/demo/DEMO-MODE.md`.

### Demo gateways and mock checkout (RON-285)

With `DEMO_MODE` on, `demo-gcash`, `demo-maya`, `demo-card` and `demo-linkbiz` are registered (`src/modules/v1/payments/providers/demo/`). Their checkout URL is the web page `/demo-checkout/<provider>/<transaction number>`, signed with `DEMO_GATEWAY_SECRET`. The page reads `GET /api/v1/demo/checkout/{providerCode}/{transactionNumber}` and posts the chosen outcome (success, failure, cancel, timeout) to `.../complete`; the API turns it into a signed notification and runs it through `PaymentService.handleNotification`, the same path as `POST /api/v1/payments/notifications/{code}`. Both routes answer 404 with demo mode off. Details and the outcome table: `docs/demo/DEMO-MODE.md`.

At startup, `DemoChannelsSyncService` (RON-286) links the seeded `gcash`, `maya`, `card` and `linkbiz` channels to their demo gateways and enables them while `DEMO_MODE` is on (only when they have no provider or a `demo-*` one), and disables channels pointing at `demo-*` gateways while it is off. Each change is audited as a System action.

### Settlement reconciliation (RON-287)

`src/modules/v1/payments/settlement/` imports provider settlement files through a `SettlementParser` (only `demo-csv` today), matches each line against succeeded or refunded payments of that provider received that day (Asia/Manila, receipt time, as the sales report counts them) and stores the result in `settlement_batches` and `settlement_lines`. Line statuses: `matched`, `amount_mismatch`, `unknown_reference`, `missing_in_file`, `duplicate`. Reading needs `payments.reconciliation:read`; importing, resolving a line and the demo generator (`POST /api/v1/settlements/demo-file`, 404 with `DEMO_MODE` off) need `payments.deposits:verify`. Imports and resolutions are audited. Details: `docs/demo/DEMO-MODE.md`.
