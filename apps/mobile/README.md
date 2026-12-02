# mobile

A new Flutter project.

## Getting Started

This project is a starting point for a Flutter application.

A few resources to get you started if this is your first Flutter project:

- [Lab: Write your first Flutter app](https://docs.flutter.dev/get-started/codelab)
- [Cookbook: Useful Flutter samples](https://docs.flutter.dev/cookbook)

For help getting started with Flutter development, view the
[online documentation](https://docs.flutter.dev/), which offers tutorials,
samples, guidance on mobile development, and a full API reference.

## Build configuration

Configuration is compiled in with `--dart-define`. It is **not** read from a
bundled `.env`: a Flutter asset ships inside the APK in cleartext and is
readable by unzipping the package.

```bash
# Local development — no flags needed; debug falls back to the emulator alias
flutter run

# Explicit backend
flutter run --dart-define=API_BASE_URL=http://10.0.2.2:3000/api

# Release
flutter build apk --release \
  --dart-define=API_BASE_URL=https://api.example.com/api \
  --dart-define=API_VERSION=v1
```

A **release build refuses to start without `API_BASE_URL`** and requires
`https://`. There is deliberately no fallback — a silent default is how a
production build ends up talking plaintext to a laptop address. The release
manifest denies cleartext traffic (`usesCleartextTraffic="false"`); the
debug-only manifest re-enables it for local HTTP work.

CI builds must pass the define.

Never put a secret in a `--dart-define` either: compiled-in values are still
recoverable from the binary. Secrets belong on the server.

## Accounts, sign-in and session (MOB-1)

What the app does for a visitor or client account:

- **Register and verify.** Register with email and password, then verify the
  email. The link in the email opens the web page; there is no app deep link
  yet. After the first sign-in the user completes the profile (name, mobile,
  birth date, nationality, gender) and accepts the Privacy Notice. These are the
  same fields as on the web (`GET/PUT /api/v1/me/profile`), and the server
  enforces `account.profile:manage`.
- **Two-step verification.** An account with MFA gets a code screen after the
  password: authenticator code, recovery code or email code. The app opens only
  for a valid code.
- **Announcement.** When an announcement is active and the app is opened signed
  out, it shows before the sign-in screen (`GET /api/v1/announcements/active`).
- **Session.** The session cookie is kept in encrypted storage
  (`flutter_secure_storage`, backed by the Android Keystore), so reopening the
  app restores it. Settings > Security has an optional "Unlock with fingerprint
  or face" switch; the device screen lock works too. Signing out clears the saved
  session. The app asks for the unlock when it is opened; it does not lock again
  when it returns from the background yet.
- **Help and contact.** `/help` reads `GET /api/v1/support/contacts` (set by
  admins under Policies > Help desk) and works signed out. It is linked from the
  sign-in screen and from Settings.

Staff functions are not in the app.

### Branding and build configuration

- Android application id `ph.gov.boq.qsps`, app name "QSPS". The logo is
  `assets/brand/boq.png` (the same file the web app uses).
- Launcher icons are generated from that logo by `flutter_launcher_icons`
  (settings in `pubspec.yaml`): `dart run flutter_launcher_icons`. Afterwards
  check `git diff ios/Runner.xcodeproj/project.pbxproj`: the tool rewrites the
  `ASSETCATALOG_COMPILER_GENERATE_SWIFT_ASSET_SYMBOL_EXTENSIONS` setting to
  `AppIcon`, and that change should be reverted.
- Environments (local, staging, production) are chosen with `--dart-define`
  values (see `lib/core/constants/` for the names), not Gradle flavours. One
  JSON file per environment works with `--dart-define-from-file=<file>`; keep
  files that hold real values out of git.

### Notes for local testing

- The development mailer does not deliver email. After registering, mark the
  account verified in the database:
  `UPDATE users SET email_verified = true WHERE email = '<address>';`
- The fingerprint switch is hidden until the device has a screen lock (on the
  emulator: Android Settings > Security > Screen lock).
- Providers added in MOB-1 are written by hand (no `build_runner` run needed).
- Run the tests with `flutter test`.

<!-- mob-2-booking -->
## Booking and rescheduling (MOB-2)

A signed-in client can book services, answer the questionnaire and reschedule from the app. The rules and messages come from the server, so they match the web app.

### Running it

The app reads its settings from `--dart-define`, not from a file:

```bash
flutter run --dart-define=API_BASE_URL=http://10.0.2.2:3000/api --dart-define=API_VERSION=v1
```

`10.0.2.2` is how the Android emulator reaches the backend on the host machine.

### What the client can do

- **Book:** Home > Book a service. Steps: service, location, date and time, cart, questions, review. Several services can go in one booking (up to 10). One Reference Number covers the cart.
- **See the unpaid booking:** Home shows a card with the Reference Number, items, total and pay-by time.
- **Reschedule:** Reschedule on the Home card or on the confirmation screen. The button only shows while the server would allow it.
- Paying is in the next section (MOB-3). Cancelling and expedite requests stay on the web.

### Server refusals

The app shows the server's own message and does not make up its own.

| Situation | What the app does |
| --- | --- |
| Slot is full or gone | Goes back to the cart, clears that slot, asks for a new time |
| Answer rejected | Goes back to the questions with the message under the question |
| Unpaid booking already exists | Stays on review and shows the message with the Reference Number |
| No connection | Stays on review and says nothing was booked |

### Retries do not double-book

Creating a booking and rescheduling send an `Idempotency-Key` header (a UUID).

- One key per attempt. It changes whenever the cart, an answer, a policy tick or the chosen slot changes.
- After a clear refusal from the server, a new key is made.
- After a lost connection, the **same key is kept**, so a retry replays the first booking instead of creating another.

### The questionnaire

Questions are drawn from the shared field schema in `packages/contracts`. Supported types: text, number, date, single choice, multiple choice, yes/no, file (PDF, JPG or PNG, up to 5 MB). The renderers are registered in `lib/features/bookings/presentation/widgets/questions/question_registry.dart`.

**Adding a new field type:** add it to the contracts first. `test/features/bookings/form_field_types_contract_test.dart` then fails until the registry has a Flutter renderer for it and `checkFormAnswers` knows how to check it.

### Code map

`lib/features/bookings/`

- `data/`: models, repository, cart rules, answer checks, failures, Manila time helpers
- `presentation/providers/`: wizard and reschedule controllers
- `presentation/screens/`: booking wizard and reschedule screens
- `presentation/widgets/`: steps, questions, Home cards

### Tests

```bash
dart format lib test
flutter analyze
flutter test
```

### Trying it locally

You need the backend running with at least one active service, a location, schedule slots (web admin > Schedules > Generate slots) and a published questionnaire, plus a client account with the booking permissions. Local emulator tips:

- If a test account has two-step verification on, the email code is not printed anywhere in local development. Use a test account without it.
- To check a file question, put a small PDF, JPG or PNG on the emulator with `adb push <file> /sdcard/Download/`.

## Paying a booking (MOB-3)

A client can pay an unpaid booking from the app. The app never marks a booking paid: only the server does, after the payment provider confirms.

### What the client can do

- **Pay:** Pay online on the Home card or the confirmation screen. It only shows when the total is more than ₱0. The client picks a channel, sees the total with its convenience fee, and the provider's checkout opens in an in-app browser.
- **Wait for the result:** when checkout finishes or is closed, a status screen asks the server every 3 seconds (up to 40 times, about 2 minutes). It shows "Payment received" only when the server says the payment succeeded. After that it says "Still confirming" and offers Check again.
- **Come back from a wallet app:** a return link brings the client back to the same status screen.
- **Receipt:** after a successful payment, View e-Receipt shows the PDF on screen and Download PDF saves it.
- Native wallet SDKs and in-app purchases are out of scope.

### Calls it makes

The payment API is the one the web app uses. Paths are relative to the API base.

| Step | Call |
| --- | --- |
| Channels and totals | `GET /payments/checkout/{bookingId}/channels` |
| Start a payment | `POST /payments` with `bookingId` and `channelCode`, plus an `Idempotency-Key` header |
| Check the status | `GET /payments/{id}` |
| Receipt PDF | `GET /payments/{id}/receipt` |

The server fixes the payment's return address. The app never sends one.

### What the app does

| Situation | What the app does |
| --- | --- |
| Provider has not confirmed yet | Shows "Confirming payment" and keeps asking. Never shows paid. |
| Payment failed or expired | Shows "Payment not completed". Pay again only shows if the booking can still be paid. |
| Money arrived but the booking is not paid (late payment) | Shows "Payment received" and says BOQ staff will review it. |
| Payment was refunded | Says so. |
| Connection lost while starting a payment | Keeps the same `Idempotency-Key`, so a retry cannot charge twice. |
| Receipt not ready or not the client's | Shows the server's message and a Try again button. |

### Return links

The app claims two addresses (Android: `AndroidManifest.xml`, iOS: `Info.plist`):

- `qsps://app/payments/return?paymentId=N` works as it is.
- `https://qsps.boq.gov.ph/payments/return?paymentId=N` is an Android App Link. Android only opens it in the app without asking after the web host serves `/.well-known/assetlinks.json` for this app. If the production host is different, change it in the manifest.

Not done yet: iOS universal links need Associated Domains and an Apple team, so on iOS only the `qsps://` link works for now.

### Code map

`lib/features/payments/`

- `data/`: models, repository, failure messages, rules for what the checkout browser may open
- `presentation/providers/`: pay controller, status polling controller, receipt providers
- `presentation/screens/`: pay, checkout browser, payment status, e-Receipt
- `presentation/widgets/`: pay button launcher, PDF viewer (`pdfx`)

### Trying it locally

You need the backend with `PAYMENT_FAKE_ENABLED=true` and channels switched on for the fake provider. The fake provider has no checkout page, so the in-app browser lands on the return address at once and the app shows "Confirming payment". It turns to paid when the backend receives the provider's signed notification for that payment. Send one with the secret from `FAKE_PAYMENT_SECRET`.

- Test the return link on an emulator:

```bash
adb shell am start -a android.intent.action.VIEW -d "qsps://app/payments/return?paymentId=N" ph.gov.boq.qsps
```

- If the PDF cannot be drawn on a device, the screen says so and Download PDF still works.
- Tests: `flutter test test/features/payments`.
