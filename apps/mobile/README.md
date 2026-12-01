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
