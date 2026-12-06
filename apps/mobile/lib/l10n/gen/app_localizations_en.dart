// ignore: unused_import
import 'package:intl/intl.dart' as intl;
import 'app_localizations.dart';

// ignore_for_file: type=lint

/// The translations for English (`en`).
class AppLocalizationsEn extends AppLocalizations {
  AppLocalizationsEn([String locale = 'en']) : super(locale);

  @override
  String get aNotificationOnThisPhoneWhen =>
      'A notification on this phone when your booking, payment or document changes';

  @override
  String get aTappableCard => 'A tappable card';

  @override
  String get aTicketOrItineraryHelpsStaff =>
      'A ticket or itinerary helps staff decide. PDF, JPG or PNG, up to 5 MB. Only BOQ staff can open it.';

  @override
  String get acceptAndContinue => 'Accept and continue';

  @override
  String get account => 'Account';

  @override
  String get addAnotherService => 'Add another service';

  @override
  String get alreadyHaveAnAccount => 'Already have an account?';

  @override
  String amount(Object amountCentavos) {
    return 'Amount $amountCentavos';
  }

  @override
  String get anEReceiptCarriesNoPersonal =>
      'An e-Receipt carries no personal details.';

  @override
  String get answerTheQuestions => 'Answer the questions';

  @override
  String answeredFor(String services) {
    return 'Answered for $services.';
  }

  @override
  String get appdialogConfirmContext => 'AppDialog.confirm(context, ...)';

  @override
  String get askBoqToFitYouIn =>
      'Ask BOQ to fit you in, for example before urgent travel. Staff review each request. If it is approved you get a booking in a slot, which you then pay for like any other booking.';

  @override
  String get askForADateThatHas =>
      'Ask for a date that has no open slot. BOQ staff decide; if they approve, you get a booking to pay. Fields marked * are required.';

  @override
  String get askForItWhenYouOpen =>
      'Ask for it when you open the app. Your screen lock works too.';

  @override
  String askedForAt(Object requestedDate, Object locationName) {
    return 'Asked for $requestedDate at $locationName';
  }

  @override
  String get attachATravelDocument => 'Attach a travel document';

  @override
  String get authenticatorApp => 'Authenticator app';

  @override
  String get backToHome => 'Back to home';

  @override
  String get backToSignIn => 'Back to Sign In';

  @override
  String get book => 'Book';

  @override
  String get bookAService => 'Book a service';

  @override
  String get bookAServiceAndYourNext =>
      'Book a service and your next visit, with its QR code, shows here.';

  @override
  String get bookAnAppointment => 'Book an appointment';

  @override
  String get bookAnOpenSlot => 'Book an open slot';

  @override
  String bookedFor(Object endsAt) {
    return 'Booked for $endsAt';
  }

  @override
  String get booking => 'Booking';

  @override
  String booking2(Object referenceNumber) {
    return 'Booking $referenceNumber';
  }

  @override
  String get bookingAndPaymentAlerts => 'Booking and payment alerts';

  @override
  String get bookingAwaitingPayment => 'Booking awaiting payment';

  @override
  String get bookingNotFound => 'Booking not found';

  @override
  String get bookingTerms => 'Booking terms';

  @override
  String get boqStaffUseYourAnswersTo =>
      'BOQ staff use your answers to prepare for your visit. Questions marked * are required. You can change your answers until you pay.';

  @override
  String get boqStaffWillReviewYourRequest =>
      'BOQ staff will review your request. You will be notified of the decision.';

  @override
  String get bureauOfQuarantine => 'Bureau of Quarantine';

  @override
  String get cancel => 'Cancel';

  @override
  String get cancelAndRequestRefund => 'Cancel and request refund';

  @override
  String get cancelBooking => 'Cancel booking';

  @override
  String cancelRefundContactBoq(int hours) {
    return 'This booking can no longer be cancelled in the app: your appointment is less than $hours hours away, a service was already checked in, or the refund period has passed. Please contact BOQ if you need to cancel.';
  }

  @override
  String cancelRefundNotice(int hours) {
    return 'Up to $hours hours before your appointment. The convenience fee is not refunded.';
  }

  @override
  String cartTotalForServices(String total, int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count services',
      one: '1 service',
    );
    return 'Total $total for $_temp0, paid once.';
  }

  @override
  String get changePassword => 'Change password';

  @override
  String get checkAgain => 'Check again';

  @override
  String get checkDocument => 'Check document';

  @override
  String get checkYourEmail => 'Check your email';

  @override
  String get chooseADateAndTime => 'Choose a date and time';

  @override
  String get chooseAFile => 'Choose a file';

  @override
  String get chooseALocation => 'Choose a location';

  @override
  String get chooseANewDateAndTime => 'Choose a new date and time';

  @override
  String get chooseAServiceAPlaceAnd => 'Choose a service, a place and a time';

  @override
  String chooseField(String field) {
    return 'Choose $field';
  }

  @override
  String get chooseHowToPay => 'Choose how to pay';

  @override
  String get completeYourProfile => 'Complete your profile';

  @override
  String get confirmingReservesEverySlotAboveTogether =>
      'Confirming reserves every slot above together, under one Reference Number. You do not need to pay now, but an unpaid booking is held for a limited time.';

  @override
  String get continueText => 'Continue';

  @override
  String get copyAllCodes => 'Copy all codes';

  @override
  String get copySetupKey => 'Copy setup key';

  @override
  String couldNotReachTheServerShowing(Object savedAt) {
    return 'Could not reach the server. Showing your saved copy. Last updated $savedAt. It may be out of date.';
  }

  @override
  String get createAccount => 'Create Account';

  @override
  String get createAnAccountToGetStarted => 'Create an account to get started';

  @override
  String get dark => 'Dark';

  @override
  String get debugBuildsOnly => 'Debug builds only';

  @override
  String get deleteAccount => 'Delete account';

  @override
  String get deletingYourAccountSignsYouOut =>
      'Deleting your account signs you out on every device and removes your name, email, mobile number, birth date, nationality and gender. You cannot undo this.';

  @override
  String get designSystem => 'Design system';

  @override
  String get destructive => 'Destructive';

  @override
  String get disabled => 'Disabled';

  @override
  String get document => 'Document';

  @override
  String get donTHaveAnAccount => 'Don\'t have an account?';

  @override
  String get done => 'Done';

  @override
  String get downloadPdf => 'Download PDF';

  @override
  String get eReceipt => 'e-Receipt';

  @override
  String get editProfile => 'Edit profile';

  @override
  String get email => 'Email';

  @override
  String get enabledForThisAccount => 'Enabled for this account';

  @override
  String enterTheCodeWeTextedTo(Object _sentTo) {
    return 'Enter the code we texted to $_sentTo.';
  }

  @override
  String get enterTheDocumentNumberAndThe =>
      'Enter the document number and the verification code printed on the document.';

  @override
  String get enterYourEmailAndWeWill =>
      'Enter your email and we will send you a link to reset it.';

  @override
  String get expediteRequests => 'Expedite requests';

  @override
  String get followDeviceTheme => 'Follow device theme';

  @override
  String forAt(Object name, Object name2) {
    return 'For $name at $name2';
  }

  @override
  String forService(Object name) {
    return 'For $name';
  }

  @override
  String get forYourInformation => 'For your information.';

  @override
  String forYourSecurityYouMustHave(Object recentSignInMinutes) {
    return 'For your security, you must have signed in within the last $recentSignInMinutes minutes. If not, sign out, sign in again with your text message code, and come back.';
  }

  @override
  String get forgotPassword => 'Forgot password?';

  @override
  String get fullyBooked => 'Fully booked';

  @override
  String get getNewRecoveryCodes => 'Get new recovery codes';

  @override
  String get getStarted => 'Get started';

  @override
  String get greyedOutTimesAreFullOr =>
      'Greyed-out times are full or closed and cannot be picked.';

  @override
  String get helpAndContact => 'Help and contact';

  @override
  String get home => 'Home';

  @override
  String get iAlreadyPaidCheckAgain => 'I already paid, check again';

  @override
  String iHaveReadAndAccept(Object title) {
    return 'I have read and accept \"$title\".';
  }

  @override
  String get iHaveReadAndAcceptThe =>
      'I have read and accept the Privacy Notice';

  @override
  String get iSavedMyRecoveryCodes => 'I saved my recovery codes';

  @override
  String ifHasAnAccountWeSent(Object email) {
    return 'If $email has an account, we sent a link to reset the password. Open it, choose a new password, then come back and sign in.';
  }

  @override
  String issued(Object issuedAt) {
    return 'Issued $issuedAt';
  }

  @override
  String get joinQsps => 'Join QSPS';

  @override
  String get light => 'Light';

  @override
  String get loading => 'Loading';

  @override
  String memberSince(Object createdAt) {
    return 'Member since $createdAt';
  }

  @override
  String get mobileNumberAndSms => 'Mobile number and SMS';

  @override
  String get myBookings => 'My bookings';

  @override
  String get myDocuments => 'My Documents';

  @override
  String get needADateWithNoOpen => 'Need a date with no open slot?';

  @override
  String get needHelp => 'Need help?';

  @override
  String get needHelpWithYourQspsAccount =>
      'Need help with your QSPS account or an application? Reach the Bureau of Quarantine here.';

  @override
  String get nextSteps => 'Next steps';

  @override
  String get no => 'No';

  @override
  String get noAnnouncementsRightNow => 'No announcements right now.';

  @override
  String get noDocumentToShow => 'No document to show';

  @override
  String get noEReceiptToShow => 'No e-Receipt to show';

  @override
  String get noOpenSlotOnYourDate =>
      'No open slot on your date? Request an expedite';

  @override
  String get noServicesAddedYet => 'No services added yet.';

  @override
  String get noTimeThatWorksRequestAn =>
      'No time that works? Request an expedite';

  @override
  String get noUpcomingVisit => 'No upcoming visit';

  @override
  String get noneOfYourServicesHasQuestions =>
      'None of your services has questions to answer.';

  @override
  String get nothingToPay => 'Nothing to pay';

  @override
  String get nothingToReschedule => 'Nothing to reschedule';

  @override
  String get nothingToVerify => 'Nothing to verify';

  @override
  String now(Object endsAt) {
    return 'Now: $endsAt';
  }

  @override
  String get offlineActionNote =>
      'You\'re offline. This needs a connection; try again when you\'re back online.';

  @override
  String get offlineBanner =>
      'You\'re offline. Showing what was saved on this phone.';

  @override
  String get offlineDocumentDetails => 'Document details';

  @override
  String get offlineDocumentIssued => 'Issued';

  @override
  String get offlineDocumentLocation => 'Location';

  @override
  String offlineDocumentNeedsConnection(Object savedAt) {
    return 'The PDF needs a connection. Showing the details saved on this phone. Last updated $savedAt.';
  }

  @override
  String get offlineDocumentReference => 'Reference Number';

  @override
  String get offlineDocumentService => 'Service';

  @override
  String get offlineDocumentStatus => 'Status';

  @override
  String get offlineDocumentType => 'Type';

  @override
  String get offlineDocumentValidUntil => 'Valid until';

  @override
  String get offlineSavedBookingActions =>
      'This is a saved copy. Paying, cancelling and rescheduling need a connection; pull down to refresh when you\'re back online.';

  @override
  String get offlineToastTitle => 'You\'re offline';

  @override
  String onlyOpenTimesAtAreShown(Object locationName) {
    return 'Only open times at $locationName are shown. Times are Philippine time.';
  }

  @override
  String get openAuthenticatorApp => 'Open authenticator app';

  @override
  String get openTheAppStoreOnYour =>
      'Open the app store on your phone and update QSPS.';

  @override
  String get opensYourDeviceSettings => 'Opens your device settings';

  @override
  String get payAtTheBoqCashier => 'Pay at the BOQ cashier';

  @override
  String payByOrTheBookingIs(Object deadline) {
    return 'Pay by $deadline or the booking is cancelled and the slot is released.';
  }

  @override
  String payByOrTheBookingIs2(Object hold) {
    return 'Pay by $hold or the booking is cancelled and the slot is released.';
  }

  @override
  String payByToKeepThisSlot(Object feeCentavos, Object hold) {
    return 'Pay $feeCentavos by $hold to keep this slot.';
  }

  @override
  String payByToKeepYourSlot(Object deadline) {
    return 'Pay by $deadline to keep your slot.';
  }

  @override
  String get payNow => 'Pay now';

  @override
  String get payOnProviderPage =>
      'You will pay on your payment provider\'s secure page. Your booking is marked paid only after the provider confirms your payment.';

  @override
  String get payOnProviderPageDemo =>
      'You will pay on your payment provider\'s secure page. Your booking is marked paid only after the provider confirms your payment. Ways to pay marked Demo use a test checkout: no real money is moved.';

  @override
  String get payOnline => 'Pay online';

  @override
  String get payment => 'Payment';

  @override
  String get paymentReceived => 'Payment received';

  @override
  String get pdfJpgOrPngUpTo => 'PDF, JPG or PNG, up to 5 MB.';

  @override
  String get phoneEmailAndServiceHours => 'Phone, email and service hours';

  @override
  String get pleaseAcceptThePrivacyNoticeTo =>
      'Please accept the Privacy Notice to create an account.';

  @override
  String get pointTheCameraAtTheQr =>
      'Point the camera at the QR code on the document or e-Receipt.';

  @override
  String get previewFeatures => 'Preview features';

  @override
  String get primary => 'Primary';

  @override
  String get primaryWithIcon => 'Primary with icon';

  @override
  String get print => 'Print';

  @override
  String get privacyNotice => 'Privacy Notice';

  @override
  String get qspsIsLocked => 'QSPS is locked';

  @override
  String get questionsForThisService => 'Questions for this service';

  @override
  String get readThePrivacyNotice => 'Read the Privacy Notice';

  @override
  String reason(Object rejection) {
    return 'Reason: $rejection';
  }

  @override
  String get referenceNumber => 'Reference Number';

  @override
  String get remove => 'Remove';

  @override
  String get removeYourPersonalDetails => 'Remove your personal details';

  @override
  String get requestAnExpedite => 'Request an expedite';

  @override
  String get reschedule => 'Reschedule';

  @override
  String reschedule2(Object serviceName) {
    return 'Reschedule $serviceName';
  }

  @override
  String rescheduled(Object rescheduleCount, Object times) {
    return 'Rescheduled $rescheduleCount $times';
  }

  @override
  String reschedulesUsed(int count) {
    return 'Reschedules used on this item: $count';
  }

  @override
  String reschedulesUsedOfLimit(int count, int limit) {
    return 'Reschedules used on this item: $count of $limit';
  }

  @override
  String get resetOnboarding => 'Reset onboarding';

  @override
  String get retryPayment => 'Retry payment';

  @override
  String get reviewYourBooking => 'Review your booking';

  @override
  String get saveAndContinue => 'Save and continue';

  @override
  String get saveAsPdf => 'Save as PDF';

  @override
  String get saveChanges => 'Save changes';

  @override
  String get saveTheseCodesNowTheyWill =>
      'Save these codes now. They will not be shown again.';

  @override
  String get scanAnotherCode => 'Scan another code';

  @override
  String get scanAnotherDocument => 'Scan another document';

  @override
  String get secondary => 'Secondary';

  @override
  String get secureCheckout => 'Secure checkout';

  @override
  String get security => 'Security';

  @override
  String get selectThemeMode => 'Select Theme Mode';

  @override
  String get sendRequest => 'Send request';

  @override
  String get sendResetLink => 'Send reset link';

  @override
  String sent(Object createdAt) {
    return 'Sent $createdAt';
  }

  @override
  String serviceFeesEachWayToPay(Object subtotalCentavos) {
    return 'Service fees $subtotalCentavos. Each way to pay shows its convenience fee and the total you pay.';
  }

  @override
  String get setUpAuthenticatorApp => 'Set up authenticator app';

  @override
  String get setupKey => 'Setup key';

  @override
  String get share => 'Share';

  @override
  String get showThisQrCodeAtThe =>
      'Show this QR code at the Bureau of Quarantine.';

  @override
  String get showThisQrCodeAtThe2 =>
      'Show this QR code at the Bureau. Tap for details.';

  @override
  String get signIn => 'Sign In';

  @override
  String get signInToContinue => 'Sign in to continue';

  @override
  String get signOut => 'Sign out';

  @override
  String get signUp => 'Sign Up';

  @override
  String get skip => 'Skip';

  @override
  String get smsNotifications => 'SMS notifications';

  @override
  String stepOf(Object number, Object total, Object title) {
    return 'Step $number of $total · $title';
  }

  @override
  String stepOf2(Object index, Object length) {
    return 'Step $index of $length';
  }

  @override
  String get system => 'System';

  @override
  String get testBuildsOnly => 'Test builds only';

  @override
  String get textButton => 'Text button';

  @override
  String get theHolderSNameIsPartly =>
      'The holder\'s name is partly hidden to protect their privacy.';

  @override
  String get theProviderHasNotConfirmedYour =>
      'The provider has not confirmed your payment yet. If you completed the payment, it will be confirmed automatically; check your booking again later.';

  @override
  String get theQrCodeCouldNotBe =>
      'The QR code could not be drawn. Show the Reference Number instead.';

  @override
  String get theSecurityCheckCouldNotLoad =>
      'The security check could not load. Check your connection, then try again.';

  @override
  String get themeMode => 'Theme Mode';

  @override
  String get thisAccountCannotBeDeletedFrom =>
      'This account cannot be deleted from the app.';

  @override
  String get thisAnnouncementCouldNotBeLoaded =>
      'This announcement could not be loaded.';

  @override
  String thisBookingIsSoItsQr(Object status) {
    return 'This booking is $status, so its QR code is no longer used.';
  }

  @override
  String get thisIsADemoReceiptNo =>
      'This is a demo receipt. No real money was paid.';

  @override
  String get thisPaymentWasRefunded => 'This payment was refunded.';

  @override
  String get thisVersionOfQspsIsNo =>
      'This version of QSPS is no longer supported. Update the app to continue.';

  @override
  String get timesArePhilippineTime => 'Times are Philippine time.';

  @override
  String get total => 'Total';

  @override
  String total2(Object totalCentavos) {
    return 'Total $totalCentavos';
  }

  @override
  String get transactionNumber => 'Transaction number';

  @override
  String transactionNumber2(Object transaction) {
    return 'Transaction number $transaction';
  }

  @override
  String get travelDocumentOptional => 'Travel document (optional)';

  @override
  String get tryAgain => 'Try again';

  @override
  String get turnOff => 'Turn off';

  @override
  String get turnOnNotifications => 'Turn on notifications';

  @override
  String get twoStepVerification => 'Two-step verification';

  @override
  String get typeTheCode => 'Type the code';

  @override
  String get typeTheCodeInstead => 'Type the code instead';

  @override
  String get unlock => 'Unlock';

  @override
  String get unlockWithFingerprintOrFace => 'Unlock with fingerprint or face';

  @override
  String get updateNow => 'Update now';

  @override
  String get updateRequired => 'Update required';

  @override
  String get uploading => 'Uploading';

  @override
  String get useARecoveryCode => 'Use a recovery code';

  @override
  String useAtLeastCharactersWhenYou(Object passwordMinLength) {
    return 'Use at least $passwordMinLength characters. When you change it, every other device signed in to your account is signed out. You stay signed in here.';
  }

  @override
  String get useAuthenticatorApp => 'Use authenticator app';

  @override
  String validUntil(Object validUntil) {
    return 'Valid until $validUntil';
  }

  @override
  String get verification => 'Verification';

  @override
  String get verify => 'Verify';

  @override
  String get verifyADocument => 'Verify a document';

  @override
  String get verifyAndTurnOn => 'Verify and turn on';

  @override
  String get verifyMobileNumber => 'Verify mobile number';

  @override
  String get verifyNumber => 'Verify number';

  @override
  String get viewEReceipt => 'View e-Receipt';

  @override
  String get weAreWaitingForThePayment =>
      'We are waiting for the payment provider to confirm your payment. This page updates by itself; please do not pay again.';

  @override
  String get weCouldNotReachTheServer =>
      'We could not reach the server just now. Trying again…';

  @override
  String weCouldNotShowTheOn(Object subject) {
    return 'We could not show the $subject on this phone. You can still download it and open it in another app.';
  }

  @override
  String get weCouldNotTellHowThis =>
      'We could not tell how this payment went. Check again in a moment.';

  @override
  String get weNeedAFewDetailsBefore =>
      'We need a few details before you can book BOQ services.';

  @override
  String get welcomeBack => 'Welcome Back';

  @override
  String get whatWouldYouLikeToDo => 'What would you like to do today?';

  @override
  String get yes => 'Yes';

  @override
  String get youAlreadyHaveARequestWaiting =>
      'You already have a request waiting for a decision. You can send another one once BOQ staff have decided.';

  @override
  String youCanBookUpToServices(Object kMaxBookingItems) {
    return 'You can book up to $kMaxBookingItems services in one checkout.';
  }

  @override
  String get youChoseToPayAtThe =>
      'You chose to pay at the BOQ cashier. Arrive early: an unpaid booking is cancelled shortly before its slot starts.';

  @override
  String get yourBookingsPaymentsReceiptsAndIssued =>
      'Your bookings, payments, receipts and issued documents are kept as government records, shown as \"Deleted user\". Finish or cancel any active booking first.';

  @override
  String get yourEmailAddressIsHowYou =>
      'Your email address is how you sign in, so it cannot be changed here. Changing your mobile number means verifying it again before SMS can use it.';

  @override
  String get yourServices => 'Your services';
}
