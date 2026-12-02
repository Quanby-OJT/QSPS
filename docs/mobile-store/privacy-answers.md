# Store privacy answers (MOB-6)

What the app collects, so the Google Play **Data safety** form and the App Store
**privacy labels** match it. Written from the code on the `dev` branch (see
"Sources"); BOQ's data protection officer confirms before submission. Re-check it
whenever a ticket changes what the app sends.

Everything below goes to BOQ's own server over HTTPS (a release build refuses a
non-HTTPS address). Nothing is sold, and nothing is used for advertising.

## What the app collects

| Data | Why | Where it is set |
| --- | --- | --- |
| Name, email, mobile number | Create the account, contact the client about a booking | Registration and profile |
| Birth date, nationality, gender | Required for the service and documents BOQ issues (the Privacy Notice lists them) | Profile |
| Booking details and the answers to a service's questions, including a file the client attaches when a question asks for one | Process the booking | Booking |
| Payment records (amount, channel, status, e-Receipt) | Show the payment status and the receipt | Payment. **Card and wallet details are typed on the payment provider's page, opened outside the app, and never reach QSPS** |
| Account id and session | Keep the user signed in | Sign-in |
| Push token (Firebase Cloud Messaging) | Send booking and payment notifications, only when the user allows notifications | Settings > Push notifications |

## What the app can send, only when the release build turns it on

These are off unless BOQ's build settings (`MOBILE_DART_DEFINES_JSON`) switch
them on, so the answers depend on that decision. **If they are on, declare them.**

| Data | Service | Detail |
| --- | --- | --- |
| Crash reports and diagnostics | Sentry | Errors only. No personal data: IP, screenshots and the view hierarchy are switched off, and events are scrubbed before sending (`docs/sentry.md`) |
| Screen views, and the account id as a user id | PostHog | No name, email or other person property is sent (`docs/posthog.md`) |

## What stays on the device

- **Fingerprint / face unlock** is the phone's own check. The app learns only
  "passed" or "failed" and never receives biometric data.
- The saved session is kept in the phone's encrypted storage.

## Google Play: Data safety form

| Question | Answer |
| --- | --- |
| Does the app collect or share user data? | Collects: yes. Shares with third parties: no, except the service providers below, which process data for BOQ and are not "sharing" under Play's definition |
| Is all data encrypted in transit? | Yes (HTTPS only) |
| Can users request data deletion? | **Open item**, see below |

Data types to declare as **collected**, purposes "App functionality" and
"Account management", not shared, required (the user cannot use the app
without it):

- Personal info: Name; Email address; Phone number; Other info (date of birth,
  nationality, gender)
- Files and docs: Files and docs (the attachment a booking question may ask for)
- App activity: Other user-generated content (booking answers)
- Device or other IDs: User IDs (account id) and the push token

If the build enables them, also: App info and performance: Crash logs and
Diagnostics (Sentry, purpose Analytics); App activity: App interactions
(PostHog, purpose Analytics).

Not collected: precise or approximate location, contacts, photos or videos,
audio, health, financial info (card details are never in the app), browsing
history, advertising id.

## App Store: App privacy labels

Data **linked to the user**, used for **App Functionality**, **not used for
tracking**:

- Contact Info: Name, Email Address, Phone Number
- User Content: Other User Content (booking answers and attachments)
- Identifiers: User ID (and the device push token)
- Other Data Types: date of birth, nationality, gender

If enabled: Diagnostics: Crash Data (Sentry); Usage Data: Product Interaction
(PostHog), purpose Analytics, linked to the user because PostHog is given the
account id.

"Data Not Collected" is wrong for this app; it must not be selected. Tracking:
**No** (nothing is combined with other companies' data or used for ads), so no
App Tracking Transparency prompt is needed.

## Things the Info.plist and manifest must say

- iOS `NSFaceIDUsageDescription`: added in this ticket, because the app offers
  face unlock. Without it iOS closes the app when it asks for Face ID.
- Android `INTERNET`: added to the main manifest in this ticket. The Flutter
  template only declares it for debug and profile builds, so it must be explicit
  for a release build to reach the server.
- Camera: the QR scanner added by MOB-4 needs `CAMERA` (Android) and
  `NSCameraUsageDescription` (iOS). They come with MOB-4; list "Camera" as used
  for scanning only, nothing stored, once it is merged. The scanned code is sent
  to BOQ's server to check it, and the picture is never kept.

## Sources

`apps/web/features/auth/privacy-notice/lib/privacy-notice.ts` (the fields BOQ
tells clients it collects), `apps/mobile/lib/features/profile/data/client_profile.dart`,
`apps/mobile/README.md`, `docs/sentry.md`, `docs/posthog.md`,
`docs/DOMAIN-MODEL.md` (`device_tokens`, `notifications`, `payments`).

## Account deletion (AUTH-5)

Users can delete their account in the app (Settings > Delete account), on the website (Account > Delete account), and the steps are on the public `/account-deletion` page. Deletion removes personal details (name, email, mobile number, birth date, nationality, gender) and ends every session. Booking, payment, receipt and document records are kept without those details for the retention period set by BOQ.