# Mobile app releases (MOB-6)

How the QSPS app reaches Google Play and the App Store, who owns what, and what
has to be in place before the first upload. TOR §VIII.2: the Service Provider
helps BOQ register, publish and maintain the app in both stores. BOQ owns the
developer accounts, pays their fees and holds the signing keys.

## Status

BOQ has not created its store accounts yet, so nothing here has been run against
a real store. What was tested without them:

| Part | Tested how |
| --- | --- |
| Android release build is signed, and refuses to build unsigned | A throwaway keystore on a developer machine (see "Check signing without store accounts") |
| No signing key is committed | `scripts/check-no-signing-keys.sh`, run by CI on every pull request |
| Update-required check (server and app) | Unit and widget tests, and the policy screen with an emulator |
| Release workflow file | Read through and parsed; **not run** (it needs BOQ's secrets) |
| iOS archive and TestFlight upload | **Not run.** It needs a Mac runner, an Apple developer account and an App Store Connect key |

Plan for the first real release: do it as a manual run with upload off, then
with upload on, and watch it (see "First release").

## How a release works

Push a tag that starts with `mobile-v`:

```bash
git tag mobile-v1.2.0
git push origin mobile-v1.2.0
```

`.github/workflows/mobile-release.yml` then:

1. Takes the version (`1.2.0`) from the tag and the build number from the run
   number of this workflow. The build number only goes up, which both stores
   require. It is printed in the run summary: that is the number to use in the
   update check below.
2. **Android:** builds a signed App Bundle, checks it is signed by the release
   key and not the debug key, keeps it as a run artifact for 30 days, and
   uploads it to the Google Play **internal** track.
3. **iOS:** on a macOS runner, builds and archives the app, signs it with
   Apple's cloud signing, and sends it to **TestFlight**.

Both jobs run in the `mobile-release` GitHub environment, so BOQ can require an
approval before either runs.

**Manual run:** Actions, Mobile release, Run workflow. Enter a version. Leave
"Upload" off to only build (the Android bundle and the iOS archive are kept as
run artifacts). The date tags made by `release-changelog.yml` (`v2026.07.05`)
are separate and do not start with `mobile-v`.

## What BOQ owns and sets (Settings, Environments, `mobile-release`)

Nothing below is in the repository, and none of it is ever committed.

| Name | Kind | What it is |
| --- | --- | --- |
| `API_BASE_URL` | variable | The server address the store build talks to, `https://...` |
| `PLAY_RELEASE_STATUS` | variable, optional | `completed` (default), or `draft` for a brand-new Play app until its first release is made in the Play Console |
| `ANDROID_KEYSTORE_BASE64` | secret | The upload keystore file, base64 |
| `ANDROID_KEYSTORE_PASSWORD` | secret | Its password |
| `ANDROID_KEY_ALIAS` | secret | The key's alias |
| `ANDROID_KEY_PASSWORD` | secret | The key's password |
| `PLAY_SERVICE_ACCOUNT_JSON` | secret | A Google Cloud service account with Play Console access, as JSON |
| `APP_STORE_CONNECT_KEY_BASE64` | secret | The App Store Connect API key (`AuthKey_XXXX.p8`), base64 |
| `APP_STORE_CONNECT_KEY_ID` | secret | That key's id |
| `APP_STORE_CONNECT_ISSUER_ID` | secret | The issuer id shown beside it |
| `APPLE_TEAM_ID` | secret | The 10-character Apple developer team id |
| `MOBILE_DART_DEFINES_JSON` | secret, optional | The other build settings as one JSON object, for example `{"SENTRY_ENABLED":"true","SENTRY_DSN":"..."}`. Holds the Sentry, PostHog and `FIREBASE_*` values. Without it the store build has no crash reporting, analytics or push. |

Make the keystore base64 with `base64 -w0 upload.jks` (Linux, macOS) or
`[Convert]::ToBase64String([IO.File]::ReadAllBytes("upload.jks"))` (PowerShell).
The Android key, once registered with Google Play, is what proves updates come
from BOQ: keep a backup of it somewhere BOQ controls.

Apple side: the App Store Connect key needs the **App Manager** role (or
Admin) so it can create signing certificates and upload builds.

## Check signing without store accounts

On a machine with the Android SDK (PowerShell). This uses a throwaway key that
is not worth anything, and nothing is uploaded.

```powershell
$ks = "$env:TEMP\throwaway.jks"
keytool -genkeypair -keystore $ks -alias throwaway -keyalg RSA -keysize 2048 -validity 30 `
  -storepass throwaway123 -keypass throwaway123 -dname "CN=throwaway"

# 1. Without a key the release build must refuse to run.
Remove-Item Env:ANDROID_KEYSTORE_PATH -ErrorAction SilentlyContinue
cd apps\mobile
flutter build appbundle --release --dart-define=API_BASE_URL=https://api.example.com/api
# expected: "Release signing is not configured..."

# 2. With the key it builds and is signed.
$env:ANDROID_KEYSTORE_PATH = $ks
$env:ANDROID_KEYSTORE_PASSWORD = "throwaway123"
$env:ANDROID_KEY_ALIAS = "throwaway"
$env:ANDROID_KEY_PASSWORD = "throwaway123"
flutter build appbundle --release --build-number=2 `
  --dart-define=API_BASE_URL=https://api.example.com/api --dart-define=APP_BUILD_NUMBER=2
jarsigner -verify -certs build\app\outputs\bundle\release\app-release.aab
```

## Android build tools

Flutter 3.47 refuses to build with a Gradle older than 8.14 or an Android Gradle
Plugin older than 8.11.1, or a Kotlin plugin older than 2.2.20. The project had
Gradle 8.12, plugin 8.9.1 and Kotlin 2.1.0, so no
Android release build could be made until MOB-6 raised them
(`android/gradle/wrapper/gradle-wrapper.properties` and
`android/settings.gradle.kts`). The regular CI does not build Android, so this
was not noticed earlier. When Flutter is upgraded again, this is the first place
to look if the Android build stops.

## Telling old apps to update

Raise the oldest allowed build on the policy screen, group **Mobile app**
(`mobile.min_build_android`, `mobile.min_build_ios`), to the build number of
the release people must move to. A build below it opens the "Update required"
screen with a button to the store link (`mobile.android_store_url`,
`mobile.ios_store_url`). The check never blocks anyone when the server cannot
be reached. Details: `apps/mobile/README.md`, "App version check (MOB-6)".

Raise it only after the new build is live in the store for everyone, never
before: people would be told to update to something they cannot get yet.

## First release (when BOQ's accounts exist)

1. BOQ creates the Google Play Console and Apple Developer accounts and pays
   their fees (out of scope for the Service Provider).
2. Create the app in each store with the ids already in the project:
   `ph.gov.boq.qsps` on both.
3. BOQ creates the upload key (Android), the service account (Play) and the App
   Store Connect key, and adds the secrets above to the `mobile-release`
   environment.
4. Run "Mobile release" by hand with upload off. Fix what breaks.
5. Complete the store listings (`docs/mobile-store/`) and confirm with both
   stores that the government fee payment through an external gateway is
   acceptable for this app category, before submission.
6. Tag `mobile-v1.0.0`. Install from the internal track and TestFlight, then
   promote to production in each console.
