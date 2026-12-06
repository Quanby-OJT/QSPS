# Mobile offline mode (R023)

Decision (6 Dec 2026): offline in the client mobile app is **read-only**.
Staff offline work stays on the web processing screens, which already have
their own offline queue.

## What works offline

| Screen | Offline behaviour |
| --- | --- |
| My Transactions | Last saved list, with "Last updated" (Manila time). |
| Booking detail | Last saved copy: QR code, Reference Number, Services, payment and e-Receipt details, documents. The QR code is drawn on the phone, so a client can show it at the station with no signal. |
| My Documents | Last saved list. |
| Document | The PDF needs a connection. When it cannot be fetched, the details saved with My Documents (type, status, issued, valid until, Service, location, Reference Number) are shown with "Last updated", above "Try again". |

Pull down to refresh on any of these screens tries the server again.

## What stays online-only

Booking, paying, cancelling, rescheduling, expedite requests and every
profile or account change (edit profile, mobile number, password, two-factor,
privacy consent, account deletion). Offline, their buttons are disabled with
"You're offline. This needs a connection; try again when you're back online."
under them, or the action shows a "You're offline" toast instead of opening.
Nothing is queued for later.

## How it works

- **Detecting offline** (`lib/core/network/network_status.dart`):
  `isOfflineProvider` is true when the phone reports no network
  (`connectivity_plus`) or when the last request got no answer at all
  (connection error, timeout). The next request that gets any answer, or the
  phone reconnecting, clears it. An error status from the server (404, 500)
  is an answer, so it never counts as offline.
- **Banner** (`lib/core/widgets/offline_banner.dart`): `OfflineFrame` sits
  in `MaterialApp.router`'s `builder` inside `DemoModeFrame`, so the offline
  banner stacks under the demo banner and never covers it. Its shape does not
  change between online and offline, so the navigator below is never rebuilt.
- **Cache** (`lib/features/history/data/history_cache.dart`): the last
  successful answers for the transactions list, each booking detail (newest
  30), and the documents list, stored per signed-in user.
  - Encrypted at rest: kept in `flutter_secure_storage` (Android Keystore,
    iOS Keychain), the store that already holds the session cookie.
    Copies an older app version left in plain shared preferences are deleted
    when the cache is first opened.
  - Cleared on sign-out (`HistoryCache.clearStored`, called from
    `AuthState.signOut`).
- **Network first** (`HistoryService`): every read asks the server first and
  saves a good answer. Only when the server cannot be reached (no answer, or
  a 5xx) is the saved copy shown, marked with when it was saved. A refusal
  (403, 404) shows the refusal and deletes the saved copy of that booking.
- **Strings**: all in `lib/l10n/app_en.arb` (`offline*` keys and
  `couldNotReachTheServerShowing`). Times use `deadlineLabel` (Manila).

## Testing on a device

1. Sign in, open My Transactions, a booking, My Documents and a document.
2. Turn on airplane mode.
3. The offline banner shows (under the demo banner on a demo server).
4. Transactions, the booking (QR code and Reference Number) and documents
   still open, each marked "Last updated ...". A document shows its saved
   details; its PDF needs a connection.
5. Book, Pay, Cancel, Reschedule and profile saves are disabled or say
   "You're offline".
6. Turn airplane mode off: the banner goes; pull down to refresh.
7. Sign out and back in as another user: no saved copy of the first user
   remains.
