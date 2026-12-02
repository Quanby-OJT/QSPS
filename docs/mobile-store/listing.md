# Store listing text (MOB-6)

Draft text for the Google Play and App Store listings. BOQ approves the wording
and the name before submission; nothing here has been submitted, because BOQ has
not created its store accounts yet.

Describe only what is in the release you submit. Features added by later
tickets (history, documents, QR verification: MOB-4) go in once they are in the
build.

## Names and ids

| | Value |
| --- | --- |
| App name on the device | QSPS (set in the project) |
| Store name | To be confirmed by BOQ (Play allows 30 characters, the App Store 30) |
| Android package / iOS bundle id | `ph.gov.boq.qsps` (both; cannot be changed after the first publish) |
| Developer / seller name | BOQ's own account name |
| Category | BOQ to choose; suggested Medical (Play) and Medical or Business (App Store) |

## Short description (Play, 80 characters)

> Book Bureau of Quarantine services, pay online and keep your e-receipts.

## Full description

> QSPS is the official app of the Bureau of Quarantine (BOQ) for booking its
> services.
>
> - Book a service at a BOQ location, choosing the date and time that suits you.
> - Move a booking to another slot when your plans change.
> - Pay online through the payment channel you choose, and keep the e-Receipt.
> - Get a notification when your booking or payment changes.
> - Reach the BOQ help desk from the app, even before you sign in.
> - Unlock the app with your fingerprint or face, if you turn it on.
>
> You need a QSPS account. The Bureau collects only the details it needs to
> process your bookings, as described in its Privacy Notice.

## Links

| | Address |
| --- | --- |
| Privacy policy | `<web address>/privacy` (a public page; added in this ticket) |
| Support | The help desk link, set on the policy screen (`support.ticket_url`) |
| Marketing / website | BOQ's website |
| Account deletion web page (Play) | See `review-checklist.md`: this is not in place yet |

## Contact details the stores ask for

BOQ's help desk email and phone (`support.email`, `support.phone`). Use the
values already set on the policy screen.

## Screenshots

Capture from the release build, on a phone, in English:

1. Sign-in
2. Booking: choosing a service and a slot
3. Payment: choosing a channel
4. e-Receipt
5. Help

Play wants 2 to 8 phone screenshots. The App Store wants the sizes of the
largest iPhone it asks for; take them on a Mac with the simulator.

## Age rating answers

No user-generated content, no violence, no gambling, no ads, no purchases of
digital content. Expect the lowest age rating on both. BOQ answers the
questionnaires in the consoles.
