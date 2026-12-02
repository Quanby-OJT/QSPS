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

## Push notifications (MOB-5)

The app gets a push notification for every booking, payment and document event the client is emailed about. A push carries the event, a short text and the Reference Number, and nothing else personal. Tapping it opens the related screen.

### Configuration

Push is off unless the build has all four Firebase values. They come from the Firebase project's Android (or iOS) app settings, and nothing is bundled as a file:

```bash
flutter run \
  --dart-define=API_BASE_URL=http://10.0.2.2:3000/api \
  --dart-define=FIREBASE_API_KEY=<Web API key> \
  --dart-define=FIREBASE_APP_ID=<app ID, 1:...:android:...> \
  --dart-define=FIREBASE_MESSAGING_SENDER_ID=<project number> \
  --dart-define=FIREBASE_PROJECT_ID=<project ID>
```

For now this is our own test Firebase project. It moves to BOQ's account later by changing these values and the backend's `FCM_*` settings (see `apps/backend/.env.example`), with no code change. Without the values, Firebase never starts, no token is created and the Settings tab shows no push switch.

### What the app does

| Situation | What happens |
| --- | --- |
| Sign-in, or a saved session at launch | The phone's token is registered (`POST /me/device-tokens`), if push is on and the phone allows notifications |
| The push service rotates the token | The new token is registered |
| Sign-out | The token is removed from the server (`POST /me/device-tokens/remove`) and deleted on the phone, before the session ends |
| Settings > Push notifications off | Same as sign-out, and it stays off on this phone |
| Settings > Push notifications on | Asks for the phone's permission if needed, then registers |
| A push arrives while the app is open | Shown as a local notification |
| A payment push is tapped | Opens that payment's status screen, with the e-Receipt |
| Any other push is tapped | Opens Home, where the booking is shown. Documents and history get their own screens in MOB-4 |

The server sends a push to every phone the client registered. A token Firebase rejects is deleted on the server, and a push to a client with no phone left is not sent.

### Not done yet

iOS needs an Apple Push Notification service key in the Firebase project and the Push Notifications capability in Xcode, both under an Apple developer team (MOB-6). Until then only Android receives pushes.

### Code map

`lib/features/push/`

- `data/`: the push service wrapper (`push_messaging.dart`), token registration, the server calls, the on/off preference, and where a tap goes (`push_routes.dart`)
- `presentation/providers/`: wiring into the app (registration after sign-in, foreground display, tap navigation)
- `presentation/widgets/`: the Settings switch

### Trying it locally

1. In the Firebase console, create a project, add an Android app with package name `ph.gov.boq.qsps`, and copy the four values above.
2. In Project settings > Service accounts, generate a private key and set `PUSH_PROVIDER=fcm`, `FCM_PROJECT_ID`, `FCM_CLIENT_EMAIL` and `FCM_PRIVATE_KEY` in `apps/backend/.env`. Never commit them.
3. Run the app with the defines above, sign in, and allow notifications.
4. Book a service. Within a minute the outbox worker sends "Booking confirmed" to the phone.

Without the backend settings, the worker logs `[push-dev] serialized (not sent)` instead of sending.

Tests: `flutter test test/features/push`.

## App version check (MOB-6)

When the app opens it asks the server, with no session, for the oldest build
BOQ still allows (`GET /v1/mobile/min-version`). A build below that number sees
the **Update required** screen instead of the app, with a button to the store.
It cannot be dismissed; the only ways out are to update or to tap **Check
again** once BOQ has allowed the build.

- **Where BOQ sets it:** the policy screen, group **Mobile app**:
  `mobile.min_build_android`, `mobile.min_build_ios` (the number after the `+` in
  `version: 1.0.0+N`; 1 allows every build) and the two store links
  (`mobile.android_store_url`, `mobile.ios_store_url`; blank hides the button).
- **Never a lock-out:** the check runs beside start-up and never delays it. If
  the server cannot be reached, answers slowly (5 seconds) or fails, the app
  opens as usual.
- **How the app knows its own number:** it has no `package_info_plus`, so a
  release build is given it with `--dart-define=APP_BUILD_NUMBER=N`, the same
  value it passes to `--build-number` (the release workflow sets both from one
  variable). Without the define the app uses the number mirrored in
  `SentryConstants.buildNumber`.
- **Try it on an emulator:** set `mobile.min_build_android` to 99 on the policy
  screen, then open the app. Set it back to 1 and tap **Check again**.

## Store releases (MOB-6)

A tag that starts with `mobile-v` (for example `mobile-v1.2.0`) runs
`.github/workflows/mobile-release.yml`: a signed Android App Bundle goes to the
Google Play internal track, and an iOS archive goes to TestFlight. The build
passes `--build-name`, `--build-number` and `--dart-define=APP_BUILD_NUMBER`
from the tag and the run number, so the number the stores see and the number the
update check uses are the same.

- **No key is in the repository.** The Android upload key, the Play service
  account and the App Store Connect key are secrets of BOQ's `mobile-release`
  environment. A release build without a key refuses to build
  (`android/app/build.gradle.kts`), and CI fails a pull request that commits a
  key (`scripts/check-no-signing-keys.sh`).
- **The setup, the list of secrets and a signing test with a throwaway key:**
  [`docs/MOBILE-RELEASE.md`](../../docs/MOBILE-RELEASE.md).
- **Listing text, privacy answers and the pre-submission checklist:**
  [`docs/mobile-store/`](../../docs/mobile-store/).
- **Not done here:** BOQ's store accounts do not exist yet, so the uploads and
  the iOS build have not been run. iOS push notifications still need the Xcode
  capability (see "Push notifications (MOB-5)" and the checklist).
