# Before the first submission (MOB-6)

For BOQ and the QSPS team. Nothing here is done by the release workflow; the
stores check these by hand.

## 1. Test account for the reviewers

Both stores sign in to the app during review. BOQ creates one client account on
the environment the store build points to and gives the stores its details in
"App access" (Play) and "Sign-in information" (App Store). Do not put the
password in the repository.

The account needs:

- a verified email and a completed profile, so it opens straight to the app;
- the Privacy Notice accepted;
- **no two-step verification**, because a reviewer cannot receive the code;
- at least one service and slot open, so a booking can be made, and a payment
  channel that works on the review environment.

Say in the review notes that the account is for review only.

## 2. Payment through an external gateway

The app opens the payment provider's page outside the app to pay for a booking
(a real-world government service, not digital content). Apple's guideline 3.1.3(e)
("Goods and Services Outside of the App") says a service consumed outside the
app uses a payment method other than in-app purchase. Google Play requires its
own billing for digital content, not for real-world services, so it should be
the same there. The ticket asks us to confirm with both stores before
submission, so do not rely on this reading alone:

- [ ] Ask Apple (App Review, or the Resolution Center after the first review) and
      Google Play support that fee payment for BOQ's services through an external
      gateway is acceptable for this category. Keep their answers.
- [ ] Tell the reviewers in the notes: "Fees are for a Bureau of Quarantine
      service delivered in person. Payment is made on the provider's page."

## 3. Account deletion: needs a decision

Both stores require, for an app where people can create an account, a way to
delete the account and its data: Google Play asks for an in-app path **and** a
web page, and the Data safety form asks for the web link; the App Store
(guideline 5.1.1(v)) requires deletion to be possible from within the app.

QSPS lets people register in the app. **No account-deletion feature was found
in the code reviewed for this ticket.** This cannot be settled by the release work alone: BOQ
keeps booking, payment and document records for legal retention periods
(`docs/DOMAIN-MODEL.md`, section on retention), so what "delete" means (remove
the profile and sign-in, keep the records the law requires) is BOQ's decision.

- [ ] Confirm whether account deletion exists. If not, raise it with the
      supervisor as a separate ticket before submission.
- [ ] Both stores allow a request flow (a form or email) when full deletion is
      not possible, if it is stated in the listing.

## 4. iOS push notifications

`apps/mobile/README.md` ("Not done yet") lists two steps that need a Mac and
BOQ's Apple developer account:

- [ ] Create an Apple Push Notification service key and add it to the Firebase
      project.
- [ ] In Xcode, Runner target, Signing & Capabilities: add **Push
      Notifications** and **Background Modes > Remote notifications**, then commit
      the generated `Runner.entitlements` and the Info.plist change.

Until then only Android receives pushes. This is not edited in the repository
here because it cannot be built or tried without a Mac.

## 5. Declarations the stores ask for

- [ ] Export compliance (App Store Connect asks on every build): the app uses
      only HTTPS, which is exempt encryption. When the team confirms that, add
      `ITSAppUsesNonExemptEncryption` = false to `Info.plist` so the question is
      not asked again for every upload.
- [ ] Content rating questionnaires in both consoles (see `listing.md`).
- [ ] Data safety form and privacy labels from `privacy-answers.md`, checked by
      BOQ's data protection officer.
- [ ] Privacy policy URL: `<web address>/privacy`.
- [ ] Target audience: adults and the general public; not designed for children.
- [ ] Government-app declarations, if either console asks for them (Play asks
      whether the app is a government app and for proof of affiliation).

## Account deletion (AUTH-5)

- In the app: Settings > Delete account. On the web: Account > Delete account.
- Public page for the store listings (no sign-in needed): `/account-deletion` on the QSPS website.
- Deleting disables sign-in and removes name, email, mobile number, birth date, nationality and gender. Bookings, payments, receipts and issued documents are kept as government records, shown as "Deleted user". Retention period: set by BOQ.

## App Review notes: payments

Payments in QSPS are government fees for real-world quarantine services, paid through an external payment gateway or at a BOQ cashier. They are not in-app purchases of digital goods (Sir Sean, 2 Dec 2026: no separate confirmation with the stores needed; state it in the App Review notes).