import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:intl/intl.dart' as intl;

import 'app_localizations_en.dart';

// ignore_for_file: type=lint

/// Callers can lookup localized strings with an instance of AppLocalizations
/// returned by `AppLocalizations.of(context)`.
///
/// Applications need to include `AppLocalizations.delegate()` in their app's
/// `localizationDelegates` list, and the locales they support in the app's
/// `supportedLocales` list. For example:
///
/// ```dart
/// import 'gen/app_localizations.dart';
///
/// return MaterialApp(
///   localizationsDelegates: AppLocalizations.localizationsDelegates,
///   supportedLocales: AppLocalizations.supportedLocales,
///   home: MyApplicationHome(),
/// );
/// ```
///
/// ## Update pubspec.yaml
///
/// Please make sure to update your pubspec.yaml to include the following
/// packages:
///
/// ```yaml
/// dependencies:
///   # Internationalization support.
///   flutter_localizations:
///     sdk: flutter
///   intl: any # Use the pinned version from flutter_localizations
///
///   # Rest of dependencies
/// ```
///
/// ## iOS Applications
///
/// iOS applications define key application metadata, including supported
/// locales, in an Info.plist file that is built into the application bundle.
/// To configure the locales supported by your app, you’ll need to edit this
/// file.
///
/// First, open your project’s ios/Runner.xcworkspace Xcode workspace file.
/// Then, in the Project Navigator, open the Info.plist file under the Runner
/// project’s Runner folder.
///
/// Next, select the Information Property List item, select Add Item from the
/// Editor menu, then select Localizations from the pop-up menu.
///
/// Select and expand the newly-created Localizations item then, for each
/// locale your application supports, add a new item and select the locale
/// you wish to add from the pop-up menu in the Value field. This list should
/// be consistent with the languages listed in the AppLocalizations.supportedLocales
/// property.
abstract class AppLocalizations {
  AppLocalizations(String locale)
    : localeName = intl.Intl.canonicalizedLocale(locale.toString());

  final String localeName;

  static AppLocalizations? of(BuildContext context) {
    return Localizations.of<AppLocalizations>(context, AppLocalizations);
  }

  static const LocalizationsDelegate<AppLocalizations> delegate =
      _AppLocalizationsDelegate();

  /// A list of this localizations delegate along with the default localizations
  /// delegates.
  ///
  /// Returns a list of localizations delegates containing this delegate along with
  /// GlobalMaterialLocalizations.delegate, GlobalCupertinoLocalizations.delegate,
  /// and GlobalWidgetsLocalizations.delegate.
  ///
  /// Additional delegates can be added by appending to this list in
  /// MaterialApp. This list does not have to be used at all if a custom list
  /// of delegates is preferred or required.
  static const List<LocalizationsDelegate<dynamic>> localizationsDelegates =
      <LocalizationsDelegate<dynamic>>[
        delegate,
        GlobalMaterialLocalizations.delegate,
        GlobalCupertinoLocalizations.delegate,
        GlobalWidgetsLocalizations.delegate,
      ];

  /// A list of this localizations delegate's supported locales.
  static const List<Locale> supportedLocales = <Locale>[Locale('en')];

  /// No description provided for @aNotificationOnThisPhoneWhen.
  ///
  /// In en, this message translates to:
  /// **'A notification on this phone when your booking, payment or document changes'**
  String get aNotificationOnThisPhoneWhen;

  /// No description provided for @aTappableCard.
  ///
  /// In en, this message translates to:
  /// **'A tappable card'**
  String get aTappableCard;

  /// No description provided for @aTicketOrItineraryHelpsStaff.
  ///
  /// In en, this message translates to:
  /// **'A ticket or itinerary helps staff decide. PDF, JPG or PNG, up to 5 MB. Only BOQ staff can open it.'**
  String get aTicketOrItineraryHelpsStaff;

  /// No description provided for @acceptAndContinue.
  ///
  /// In en, this message translates to:
  /// **'Accept and continue'**
  String get acceptAndContinue;

  /// No description provided for @account.
  ///
  /// In en, this message translates to:
  /// **'Account'**
  String get account;

  /// No description provided for @addAnotherService.
  ///
  /// In en, this message translates to:
  /// **'Add another service'**
  String get addAnotherService;

  /// No description provided for @alreadyHaveAnAccount.
  ///
  /// In en, this message translates to:
  /// **'Already have an account?'**
  String get alreadyHaveAnAccount;

  /// No description provided for @amount.
  ///
  /// In en, this message translates to:
  /// **'Amount {amountCentavos}'**
  String amount(Object amountCentavos);

  /// No description provided for @anEReceiptCarriesNoPersonal.
  ///
  /// In en, this message translates to:
  /// **'An e-Receipt carries no personal details.'**
  String get anEReceiptCarriesNoPersonal;

  /// No description provided for @answerTheQuestions.
  ///
  /// In en, this message translates to:
  /// **'Answer the questions'**
  String get answerTheQuestions;

  /// No description provided for @answeredFor.
  ///
  /// In en, this message translates to:
  /// **'Answered for {services}.'**
  String answeredFor(String services);

  /// No description provided for @appdialogConfirmContext.
  ///
  /// In en, this message translates to:
  /// **'AppDialog.confirm(context, ...)'**
  String get appdialogConfirmContext;

  /// No description provided for @askBoqToFitYouIn.
  ///
  /// In en, this message translates to:
  /// **'Ask BOQ to fit you in, for example before urgent travel. Staff review each request. If it is approved you get a booking in a slot, which you then pay for like any other booking.'**
  String get askBoqToFitYouIn;

  /// No description provided for @askForADateThatHas.
  ///
  /// In en, this message translates to:
  /// **'Ask for a date that has no open slot. BOQ staff decide; if they approve, you get a booking to pay. Fields marked * are required.'**
  String get askForADateThatHas;

  /// No description provided for @askForItWhenYouOpen.
  ///
  /// In en, this message translates to:
  /// **'Ask for it when you open the app. Your screen lock works too.'**
  String get askForItWhenYouOpen;

  /// No description provided for @askedForAt.
  ///
  /// In en, this message translates to:
  /// **'Asked for {requestedDate} at {locationName}'**
  String askedForAt(Object requestedDate, Object locationName);

  /// No description provided for @attachATravelDocument.
  ///
  /// In en, this message translates to:
  /// **'Attach a travel document'**
  String get attachATravelDocument;

  /// No description provided for @authenticatorApp.
  ///
  /// In en, this message translates to:
  /// **'Authenticator app'**
  String get authenticatorApp;

  /// No description provided for @backToHome.
  ///
  /// In en, this message translates to:
  /// **'Back to home'**
  String get backToHome;

  /// No description provided for @backToSignIn.
  ///
  /// In en, this message translates to:
  /// **'Back to Sign In'**
  String get backToSignIn;

  /// No description provided for @book.
  ///
  /// In en, this message translates to:
  /// **'Book'**
  String get book;

  /// No description provided for @bookAService.
  ///
  /// In en, this message translates to:
  /// **'Book a service'**
  String get bookAService;

  /// No description provided for @bookAServiceAndYourNext.
  ///
  /// In en, this message translates to:
  /// **'Book a service and your next visit, with its QR code, shows here.'**
  String get bookAServiceAndYourNext;

  /// No description provided for @bookAnAppointment.
  ///
  /// In en, this message translates to:
  /// **'Book an appointment'**
  String get bookAnAppointment;

  /// No description provided for @bookAnOpenSlot.
  ///
  /// In en, this message translates to:
  /// **'Book an open slot'**
  String get bookAnOpenSlot;

  /// No description provided for @bookedFor.
  ///
  /// In en, this message translates to:
  /// **'Booked for {endsAt}'**
  String bookedFor(Object endsAt);

  /// No description provided for @booking.
  ///
  /// In en, this message translates to:
  /// **'Booking'**
  String get booking;

  /// No description provided for @booking2.
  ///
  /// In en, this message translates to:
  /// **'Booking {referenceNumber}'**
  String booking2(Object referenceNumber);

  /// No description provided for @bookingAndPaymentAlerts.
  ///
  /// In en, this message translates to:
  /// **'Booking and payment alerts'**
  String get bookingAndPaymentAlerts;

  /// No description provided for @bookingAwaitingPayment.
  ///
  /// In en, this message translates to:
  /// **'Booking awaiting payment'**
  String get bookingAwaitingPayment;

  /// No description provided for @bookingNotFound.
  ///
  /// In en, this message translates to:
  /// **'Booking not found'**
  String get bookingNotFound;

  /// No description provided for @bookingTerms.
  ///
  /// In en, this message translates to:
  /// **'Booking terms'**
  String get bookingTerms;

  /// No description provided for @boqStaffUseYourAnswersTo.
  ///
  /// In en, this message translates to:
  /// **'BOQ staff use your answers to prepare for your visit. Questions marked * are required. You can change your answers until you pay.'**
  String get boqStaffUseYourAnswersTo;

  /// No description provided for @boqStaffWillReviewYourRequest.
  ///
  /// In en, this message translates to:
  /// **'BOQ staff will review your request. You will be notified of the decision.'**
  String get boqStaffWillReviewYourRequest;

  /// No description provided for @bureauOfQuarantine.
  ///
  /// In en, this message translates to:
  /// **'Bureau of Quarantine'**
  String get bureauOfQuarantine;

  /// No description provided for @cancel.
  ///
  /// In en, this message translates to:
  /// **'Cancel'**
  String get cancel;

  /// No description provided for @cancelAndRequestRefund.
  ///
  /// In en, this message translates to:
  /// **'Cancel and request refund'**
  String get cancelAndRequestRefund;

  /// No description provided for @cancelBooking.
  ///
  /// In en, this message translates to:
  /// **'Cancel booking'**
  String get cancelBooking;

  /// No description provided for @cancelRefundContactBoq.
  ///
  /// In en, this message translates to:
  /// **'This booking can no longer be cancelled in the app: your appointment is less than {hours} hours away, a service was already checked in, or the refund period has passed. Please contact BOQ if you need to cancel.'**
  String cancelRefundContactBoq(int hours);

  /// No description provided for @cancelRefundNotice.
  ///
  /// In en, this message translates to:
  /// **'Up to {hours} hours before your appointment. The convenience fee is not refunded.'**
  String cancelRefundNotice(int hours);

  /// No description provided for @cartTotalForServices.
  ///
  /// In en, this message translates to:
  /// **'Total {total} for {count, plural, =1{1 service} other{{count} services}}, paid once.'**
  String cartTotalForServices(String total, int count);

  /// No description provided for @changePassword.
  ///
  /// In en, this message translates to:
  /// **'Change password'**
  String get changePassword;

  /// No description provided for @checkAgain.
  ///
  /// In en, this message translates to:
  /// **'Check again'**
  String get checkAgain;

  /// No description provided for @checkDocument.
  ///
  /// In en, this message translates to:
  /// **'Check document'**
  String get checkDocument;

  /// No description provided for @checkYourEmail.
  ///
  /// In en, this message translates to:
  /// **'Check your email'**
  String get checkYourEmail;

  /// No description provided for @chooseADateAndTime.
  ///
  /// In en, this message translates to:
  /// **'Choose a date and time'**
  String get chooseADateAndTime;

  /// No description provided for @chooseAFile.
  ///
  /// In en, this message translates to:
  /// **'Choose a file'**
  String get chooseAFile;

  /// No description provided for @chooseALocation.
  ///
  /// In en, this message translates to:
  /// **'Choose a location'**
  String get chooseALocation;

  /// No description provided for @chooseANewDateAndTime.
  ///
  /// In en, this message translates to:
  /// **'Choose a new date and time'**
  String get chooseANewDateAndTime;

  /// No description provided for @chooseAServiceAPlaceAnd.
  ///
  /// In en, this message translates to:
  /// **'Choose a service, a place and a time'**
  String get chooseAServiceAPlaceAnd;

  /// No description provided for @chooseField.
  ///
  /// In en, this message translates to:
  /// **'Choose {field}'**
  String chooseField(String field);

  /// No description provided for @chooseHowToPay.
  ///
  /// In en, this message translates to:
  /// **'Choose how to pay'**
  String get chooseHowToPay;

  /// No description provided for @completeYourProfile.
  ///
  /// In en, this message translates to:
  /// **'Complete your profile'**
  String get completeYourProfile;

  /// No description provided for @confirmingReservesEverySlotAboveTogether.
  ///
  /// In en, this message translates to:
  /// **'Confirming reserves every slot above together, under one Reference Number. You do not need to pay now, but an unpaid booking is held for a limited time.'**
  String get confirmingReservesEverySlotAboveTogether;

  /// No description provided for @continueText.
  ///
  /// In en, this message translates to:
  /// **'Continue'**
  String get continueText;

  /// No description provided for @copyAllCodes.
  ///
  /// In en, this message translates to:
  /// **'Copy all codes'**
  String get copyAllCodes;

  /// No description provided for @copySetupKey.
  ///
  /// In en, this message translates to:
  /// **'Copy setup key'**
  String get copySetupKey;

  /// No description provided for @couldNotReachTheServerShowing.
  ///
  /// In en, this message translates to:
  /// **'Could not reach the server. Showing your saved copy. Last updated {savedAt}. It may be out of date.'**
  String couldNotReachTheServerShowing(Object savedAt);

  /// No description provided for @createAccount.
  ///
  /// In en, this message translates to:
  /// **'Create Account'**
  String get createAccount;

  /// No description provided for @createAnAccountToGetStarted.
  ///
  /// In en, this message translates to:
  /// **'Create an account to get started'**
  String get createAnAccountToGetStarted;

  /// No description provided for @dark.
  ///
  /// In en, this message translates to:
  /// **'Dark'**
  String get dark;

  /// No description provided for @debugBuildsOnly.
  ///
  /// In en, this message translates to:
  /// **'Debug builds only'**
  String get debugBuildsOnly;

  /// No description provided for @deleteAccount.
  ///
  /// In en, this message translates to:
  /// **'Delete account'**
  String get deleteAccount;

  /// No description provided for @deletingYourAccountSignsYouOut.
  ///
  /// In en, this message translates to:
  /// **'Deleting your account signs you out on every device and removes your name, email, mobile number, birth date, nationality and gender. You cannot undo this.'**
  String get deletingYourAccountSignsYouOut;

  /// No description provided for @designSystem.
  ///
  /// In en, this message translates to:
  /// **'Design system'**
  String get designSystem;

  /// No description provided for @destructive.
  ///
  /// In en, this message translates to:
  /// **'Destructive'**
  String get destructive;

  /// No description provided for @disabled.
  ///
  /// In en, this message translates to:
  /// **'Disabled'**
  String get disabled;

  /// No description provided for @document.
  ///
  /// In en, this message translates to:
  /// **'Document'**
  String get document;

  /// No description provided for @donTHaveAnAccount.
  ///
  /// In en, this message translates to:
  /// **'Don\'t have an account?'**
  String get donTHaveAnAccount;

  /// No description provided for @done.
  ///
  /// In en, this message translates to:
  /// **'Done'**
  String get done;

  /// No description provided for @downloadPdf.
  ///
  /// In en, this message translates to:
  /// **'Download PDF'**
  String get downloadPdf;

  /// No description provided for @eReceipt.
  ///
  /// In en, this message translates to:
  /// **'e-Receipt'**
  String get eReceipt;

  /// No description provided for @editProfile.
  ///
  /// In en, this message translates to:
  /// **'Edit profile'**
  String get editProfile;

  /// No description provided for @email.
  ///
  /// In en, this message translates to:
  /// **'Email'**
  String get email;

  /// No description provided for @enabledForThisAccount.
  ///
  /// In en, this message translates to:
  /// **'Enabled for this account'**
  String get enabledForThisAccount;

  /// No description provided for @enterTheCodeWeTextedTo.
  ///
  /// In en, this message translates to:
  /// **'Enter the code we texted to {_sentTo}.'**
  String enterTheCodeWeTextedTo(Object _sentTo);

  /// No description provided for @enterTheDocumentNumberAndThe.
  ///
  /// In en, this message translates to:
  /// **'Enter the document number and the verification code printed on the document.'**
  String get enterTheDocumentNumberAndThe;

  /// No description provided for @enterYourEmailAndWeWill.
  ///
  /// In en, this message translates to:
  /// **'Enter your email and we will send you a link to reset it.'**
  String get enterYourEmailAndWeWill;

  /// No description provided for @expediteRequests.
  ///
  /// In en, this message translates to:
  /// **'Expedite requests'**
  String get expediteRequests;

  /// No description provided for @followDeviceTheme.
  ///
  /// In en, this message translates to:
  /// **'Follow device theme'**
  String get followDeviceTheme;

  /// No description provided for @forAt.
  ///
  /// In en, this message translates to:
  /// **'For {name} at {name2}'**
  String forAt(Object name, Object name2);

  /// No description provided for @forService.
  ///
  /// In en, this message translates to:
  /// **'For {name}'**
  String forService(Object name);

  /// No description provided for @forYourInformation.
  ///
  /// In en, this message translates to:
  /// **'For your information.'**
  String get forYourInformation;

  /// No description provided for @forYourSecurityYouMustHave.
  ///
  /// In en, this message translates to:
  /// **'For your security, you must have signed in within the last {recentSignInMinutes} minutes. If not, sign out, sign in again with your text message code, and come back.'**
  String forYourSecurityYouMustHave(Object recentSignInMinutes);

  /// No description provided for @forgotPassword.
  ///
  /// In en, this message translates to:
  /// **'Forgot password?'**
  String get forgotPassword;

  /// No description provided for @fullyBooked.
  ///
  /// In en, this message translates to:
  /// **'Fully booked'**
  String get fullyBooked;

  /// No description provided for @getNewRecoveryCodes.
  ///
  /// In en, this message translates to:
  /// **'Get new recovery codes'**
  String get getNewRecoveryCodes;

  /// No description provided for @getStarted.
  ///
  /// In en, this message translates to:
  /// **'Get started'**
  String get getStarted;

  /// No description provided for @greyedOutTimesAreFullOr.
  ///
  /// In en, this message translates to:
  /// **'Greyed-out times are full or closed and cannot be picked.'**
  String get greyedOutTimesAreFullOr;

  /// No description provided for @helpAndContact.
  ///
  /// In en, this message translates to:
  /// **'Help and contact'**
  String get helpAndContact;

  /// No description provided for @home.
  ///
  /// In en, this message translates to:
  /// **'Home'**
  String get home;

  /// No description provided for @iAlreadyPaidCheckAgain.
  ///
  /// In en, this message translates to:
  /// **'I already paid, check again'**
  String get iAlreadyPaidCheckAgain;

  /// No description provided for @iHaveReadAndAccept.
  ///
  /// In en, this message translates to:
  /// **'I have read and accept \"{title}\".'**
  String iHaveReadAndAccept(Object title);

  /// No description provided for @iHaveReadAndAcceptThe.
  ///
  /// In en, this message translates to:
  /// **'I have read and accept the Privacy Notice'**
  String get iHaveReadAndAcceptThe;

  /// No description provided for @iSavedMyRecoveryCodes.
  ///
  /// In en, this message translates to:
  /// **'I saved my recovery codes'**
  String get iSavedMyRecoveryCodes;

  /// No description provided for @ifHasAnAccountWeSent.
  ///
  /// In en, this message translates to:
  /// **'If {email} has an account, we sent a link to reset the password. Open it, choose a new password, then come back and sign in.'**
  String ifHasAnAccountWeSent(Object email);

  /// No description provided for @issued.
  ///
  /// In en, this message translates to:
  /// **'Issued {issuedAt}'**
  String issued(Object issuedAt);

  /// No description provided for @joinQsps.
  ///
  /// In en, this message translates to:
  /// **'Join QSPS'**
  String get joinQsps;

  /// No description provided for @light.
  ///
  /// In en, this message translates to:
  /// **'Light'**
  String get light;

  /// No description provided for @loading.
  ///
  /// In en, this message translates to:
  /// **'Loading'**
  String get loading;

  /// No description provided for @memberSince.
  ///
  /// In en, this message translates to:
  /// **'Member since {createdAt}'**
  String memberSince(Object createdAt);

  /// No description provided for @mobileNumberAndSms.
  ///
  /// In en, this message translates to:
  /// **'Mobile number and SMS'**
  String get mobileNumberAndSms;

  /// No description provided for @myBookings.
  ///
  /// In en, this message translates to:
  /// **'My bookings'**
  String get myBookings;

  /// No description provided for @myDocuments.
  ///
  /// In en, this message translates to:
  /// **'My Documents'**
  String get myDocuments;

  /// No description provided for @needADateWithNoOpen.
  ///
  /// In en, this message translates to:
  /// **'Need a date with no open slot?'**
  String get needADateWithNoOpen;

  /// No description provided for @needHelp.
  ///
  /// In en, this message translates to:
  /// **'Need help?'**
  String get needHelp;

  /// No description provided for @needHelpWithYourQspsAccount.
  ///
  /// In en, this message translates to:
  /// **'Need help with your QSPS account or an application? Reach the Bureau of Quarantine here.'**
  String get needHelpWithYourQspsAccount;

  /// No description provided for @nextSteps.
  ///
  /// In en, this message translates to:
  /// **'Next steps'**
  String get nextSteps;

  /// No description provided for @no.
  ///
  /// In en, this message translates to:
  /// **'No'**
  String get no;

  /// No description provided for @noAnnouncementsRightNow.
  ///
  /// In en, this message translates to:
  /// **'No announcements right now.'**
  String get noAnnouncementsRightNow;

  /// No description provided for @noDocumentToShow.
  ///
  /// In en, this message translates to:
  /// **'No document to show'**
  String get noDocumentToShow;

  /// No description provided for @noEReceiptToShow.
  ///
  /// In en, this message translates to:
  /// **'No e-Receipt to show'**
  String get noEReceiptToShow;

  /// No description provided for @noOpenSlotOnYourDate.
  ///
  /// In en, this message translates to:
  /// **'No open slot on your date? Request an expedite'**
  String get noOpenSlotOnYourDate;

  /// No description provided for @noServicesAddedYet.
  ///
  /// In en, this message translates to:
  /// **'No services added yet.'**
  String get noServicesAddedYet;

  /// No description provided for @noTimeThatWorksRequestAn.
  ///
  /// In en, this message translates to:
  /// **'No time that works? Request an expedite'**
  String get noTimeThatWorksRequestAn;

  /// No description provided for @noUpcomingVisit.
  ///
  /// In en, this message translates to:
  /// **'No upcoming visit'**
  String get noUpcomingVisit;

  /// No description provided for @noneOfYourServicesHasQuestions.
  ///
  /// In en, this message translates to:
  /// **'None of your services has questions to answer.'**
  String get noneOfYourServicesHasQuestions;

  /// No description provided for @nothingToPay.
  ///
  /// In en, this message translates to:
  /// **'Nothing to pay'**
  String get nothingToPay;

  /// No description provided for @nothingToReschedule.
  ///
  /// In en, this message translates to:
  /// **'Nothing to reschedule'**
  String get nothingToReschedule;

  /// No description provided for @nothingToVerify.
  ///
  /// In en, this message translates to:
  /// **'Nothing to verify'**
  String get nothingToVerify;

  /// No description provided for @now.
  ///
  /// In en, this message translates to:
  /// **'Now: {endsAt}'**
  String now(Object endsAt);

  /// No description provided for @offlineActionNote.
  ///
  /// In en, this message translates to:
  /// **'You\'re offline. This needs a connection; try again when you\'re back online.'**
  String get offlineActionNote;

  /// No description provided for @offlineBanner.
  ///
  /// In en, this message translates to:
  /// **'You\'re offline. Showing what was saved on this phone.'**
  String get offlineBanner;

  /// No description provided for @offlineDocumentDetails.
  ///
  /// In en, this message translates to:
  /// **'Document details'**
  String get offlineDocumentDetails;

  /// No description provided for @offlineDocumentIssued.
  ///
  /// In en, this message translates to:
  /// **'Issued'**
  String get offlineDocumentIssued;

  /// No description provided for @offlineDocumentLocation.
  ///
  /// In en, this message translates to:
  /// **'Location'**
  String get offlineDocumentLocation;

  /// No description provided for @offlineDocumentNeedsConnection.
  ///
  /// In en, this message translates to:
  /// **'The PDF needs a connection. Showing the details saved on this phone. Last updated {savedAt}.'**
  String offlineDocumentNeedsConnection(Object savedAt);

  /// No description provided for @offlineDocumentReference.
  ///
  /// In en, this message translates to:
  /// **'Reference Number'**
  String get offlineDocumentReference;

  /// No description provided for @offlineDocumentService.
  ///
  /// In en, this message translates to:
  /// **'Service'**
  String get offlineDocumentService;

  /// No description provided for @offlineDocumentStatus.
  ///
  /// In en, this message translates to:
  /// **'Status'**
  String get offlineDocumentStatus;

  /// No description provided for @offlineDocumentType.
  ///
  /// In en, this message translates to:
  /// **'Type'**
  String get offlineDocumentType;

  /// No description provided for @offlineDocumentValidUntil.
  ///
  /// In en, this message translates to:
  /// **'Valid until'**
  String get offlineDocumentValidUntil;

  /// No description provided for @offlineSavedBookingActions.
  ///
  /// In en, this message translates to:
  /// **'This is a saved copy. Paying, cancelling and rescheduling need a connection; pull down to refresh when you\'re back online.'**
  String get offlineSavedBookingActions;

  /// No description provided for @offlineToastTitle.
  ///
  /// In en, this message translates to:
  /// **'You\'re offline'**
  String get offlineToastTitle;

  /// No description provided for @onlyOpenTimesAtAreShown.
  ///
  /// In en, this message translates to:
  /// **'Only open times at {locationName} are shown. Times are Philippine time.'**
  String onlyOpenTimesAtAreShown(Object locationName);

  /// No description provided for @openAuthenticatorApp.
  ///
  /// In en, this message translates to:
  /// **'Open authenticator app'**
  String get openAuthenticatorApp;

  /// No description provided for @openTheAppStoreOnYour.
  ///
  /// In en, this message translates to:
  /// **'Open the app store on your phone and update QSPS.'**
  String get openTheAppStoreOnYour;

  /// No description provided for @opensYourDeviceSettings.
  ///
  /// In en, this message translates to:
  /// **'Opens your device settings'**
  String get opensYourDeviceSettings;

  /// No description provided for @payAtTheBoqCashier.
  ///
  /// In en, this message translates to:
  /// **'Pay at the BOQ cashier'**
  String get payAtTheBoqCashier;

  /// No description provided for @payByOrTheBookingIs.
  ///
  /// In en, this message translates to:
  /// **'Pay by {deadline} or the booking is cancelled and the slot is released.'**
  String payByOrTheBookingIs(Object deadline);

  /// No description provided for @payByOrTheBookingIs2.
  ///
  /// In en, this message translates to:
  /// **'Pay by {hold} or the booking is cancelled and the slot is released.'**
  String payByOrTheBookingIs2(Object hold);

  /// No description provided for @payByToKeepThisSlot.
  ///
  /// In en, this message translates to:
  /// **'Pay {feeCentavos} by {hold} to keep this slot.'**
  String payByToKeepThisSlot(Object feeCentavos, Object hold);

  /// No description provided for @payByToKeepYourSlot.
  ///
  /// In en, this message translates to:
  /// **'Pay by {deadline} to keep your slot.'**
  String payByToKeepYourSlot(Object deadline);

  /// No description provided for @payNow.
  ///
  /// In en, this message translates to:
  /// **'Pay now'**
  String get payNow;

  /// No description provided for @payOnProviderPage.
  ///
  /// In en, this message translates to:
  /// **'You will pay on your payment provider\'s secure page. Your booking is marked paid only after the provider confirms your payment.'**
  String get payOnProviderPage;

  /// No description provided for @payOnProviderPageDemo.
  ///
  /// In en, this message translates to:
  /// **'You will pay on your payment provider\'s secure page. Your booking is marked paid only after the provider confirms your payment. Ways to pay marked Demo use a test checkout: no real money is moved.'**
  String get payOnProviderPageDemo;

  /// No description provided for @payOnline.
  ///
  /// In en, this message translates to:
  /// **'Pay online'**
  String get payOnline;

  /// No description provided for @payment.
  ///
  /// In en, this message translates to:
  /// **'Payment'**
  String get payment;

  /// No description provided for @paymentReceived.
  ///
  /// In en, this message translates to:
  /// **'Payment received'**
  String get paymentReceived;

  /// No description provided for @pdfJpgOrPngUpTo.
  ///
  /// In en, this message translates to:
  /// **'PDF, JPG or PNG, up to 5 MB.'**
  String get pdfJpgOrPngUpTo;

  /// No description provided for @phoneEmailAndServiceHours.
  ///
  /// In en, this message translates to:
  /// **'Phone, email and service hours'**
  String get phoneEmailAndServiceHours;

  /// No description provided for @pleaseAcceptThePrivacyNoticeTo.
  ///
  /// In en, this message translates to:
  /// **'Please accept the Privacy Notice to create an account.'**
  String get pleaseAcceptThePrivacyNoticeTo;

  /// No description provided for @pointTheCameraAtTheQr.
  ///
  /// In en, this message translates to:
  /// **'Point the camera at the QR code on the document or e-Receipt.'**
  String get pointTheCameraAtTheQr;

  /// No description provided for @previewFeatures.
  ///
  /// In en, this message translates to:
  /// **'Preview features'**
  String get previewFeatures;

  /// No description provided for @primary.
  ///
  /// In en, this message translates to:
  /// **'Primary'**
  String get primary;

  /// No description provided for @primaryWithIcon.
  ///
  /// In en, this message translates to:
  /// **'Primary with icon'**
  String get primaryWithIcon;

  /// No description provided for @print.
  ///
  /// In en, this message translates to:
  /// **'Print'**
  String get print;

  /// No description provided for @privacyNotice.
  ///
  /// In en, this message translates to:
  /// **'Privacy Notice'**
  String get privacyNotice;

  /// No description provided for @qspsIsLocked.
  ///
  /// In en, this message translates to:
  /// **'QSPS is locked'**
  String get qspsIsLocked;

  /// No description provided for @questionsForThisService.
  ///
  /// In en, this message translates to:
  /// **'Questions for this service'**
  String get questionsForThisService;

  /// No description provided for @readThePrivacyNotice.
  ///
  /// In en, this message translates to:
  /// **'Read the Privacy Notice'**
  String get readThePrivacyNotice;

  /// No description provided for @reason.
  ///
  /// In en, this message translates to:
  /// **'Reason: {rejection}'**
  String reason(Object rejection);

  /// No description provided for @referenceNumber.
  ///
  /// In en, this message translates to:
  /// **'Reference Number'**
  String get referenceNumber;

  /// No description provided for @remove.
  ///
  /// In en, this message translates to:
  /// **'Remove'**
  String get remove;

  /// No description provided for @removeYourPersonalDetails.
  ///
  /// In en, this message translates to:
  /// **'Remove your personal details'**
  String get removeYourPersonalDetails;

  /// No description provided for @requestAnExpedite.
  ///
  /// In en, this message translates to:
  /// **'Request an expedite'**
  String get requestAnExpedite;

  /// No description provided for @reschedule.
  ///
  /// In en, this message translates to:
  /// **'Reschedule'**
  String get reschedule;

  /// No description provided for @reschedule2.
  ///
  /// In en, this message translates to:
  /// **'Reschedule {serviceName}'**
  String reschedule2(Object serviceName);

  /// No description provided for @rescheduled.
  ///
  /// In en, this message translates to:
  /// **'Rescheduled {rescheduleCount} {times}'**
  String rescheduled(Object rescheduleCount, Object times);

  /// No description provided for @reschedulesUsed.
  ///
  /// In en, this message translates to:
  /// **'Reschedules used on this item: {count}'**
  String reschedulesUsed(int count);

  /// No description provided for @reschedulesUsedOfLimit.
  ///
  /// In en, this message translates to:
  /// **'Reschedules used on this item: {count} of {limit}'**
  String reschedulesUsedOfLimit(int count, int limit);

  /// No description provided for @resetOnboarding.
  ///
  /// In en, this message translates to:
  /// **'Reset onboarding'**
  String get resetOnboarding;

  /// No description provided for @retryPayment.
  ///
  /// In en, this message translates to:
  /// **'Retry payment'**
  String get retryPayment;

  /// No description provided for @reviewYourBooking.
  ///
  /// In en, this message translates to:
  /// **'Review your booking'**
  String get reviewYourBooking;

  /// No description provided for @saveAndContinue.
  ///
  /// In en, this message translates to:
  /// **'Save and continue'**
  String get saveAndContinue;

  /// No description provided for @saveAsPdf.
  ///
  /// In en, this message translates to:
  /// **'Save as PDF'**
  String get saveAsPdf;

  /// No description provided for @saveChanges.
  ///
  /// In en, this message translates to:
  /// **'Save changes'**
  String get saveChanges;

  /// No description provided for @saveTheseCodesNowTheyWill.
  ///
  /// In en, this message translates to:
  /// **'Save these codes now. They will not be shown again.'**
  String get saveTheseCodesNowTheyWill;

  /// No description provided for @scanAnotherCode.
  ///
  /// In en, this message translates to:
  /// **'Scan another code'**
  String get scanAnotherCode;

  /// No description provided for @scanAnotherDocument.
  ///
  /// In en, this message translates to:
  /// **'Scan another document'**
  String get scanAnotherDocument;

  /// No description provided for @secondary.
  ///
  /// In en, this message translates to:
  /// **'Secondary'**
  String get secondary;

  /// No description provided for @secureCheckout.
  ///
  /// In en, this message translates to:
  /// **'Secure checkout'**
  String get secureCheckout;

  /// No description provided for @security.
  ///
  /// In en, this message translates to:
  /// **'Security'**
  String get security;

  /// No description provided for @selectThemeMode.
  ///
  /// In en, this message translates to:
  /// **'Select Theme Mode'**
  String get selectThemeMode;

  /// No description provided for @sendRequest.
  ///
  /// In en, this message translates to:
  /// **'Send request'**
  String get sendRequest;

  /// No description provided for @sendResetLink.
  ///
  /// In en, this message translates to:
  /// **'Send reset link'**
  String get sendResetLink;

  /// No description provided for @sent.
  ///
  /// In en, this message translates to:
  /// **'Sent {createdAt}'**
  String sent(Object createdAt);

  /// No description provided for @serviceFeesEachWayToPay.
  ///
  /// In en, this message translates to:
  /// **'Service fees {subtotalCentavos}. Each way to pay shows its convenience fee and the total you pay.'**
  String serviceFeesEachWayToPay(Object subtotalCentavos);

  /// No description provided for @setUpAuthenticatorApp.
  ///
  /// In en, this message translates to:
  /// **'Set up authenticator app'**
  String get setUpAuthenticatorApp;

  /// No description provided for @setupKey.
  ///
  /// In en, this message translates to:
  /// **'Setup key'**
  String get setupKey;

  /// No description provided for @share.
  ///
  /// In en, this message translates to:
  /// **'Share'**
  String get share;

  /// No description provided for @showThisQrCodeAtThe.
  ///
  /// In en, this message translates to:
  /// **'Show this QR code at the Bureau of Quarantine.'**
  String get showThisQrCodeAtThe;

  /// No description provided for @showThisQrCodeAtThe2.
  ///
  /// In en, this message translates to:
  /// **'Show this QR code at the Bureau. Tap for details.'**
  String get showThisQrCodeAtThe2;

  /// No description provided for @signIn.
  ///
  /// In en, this message translates to:
  /// **'Sign In'**
  String get signIn;

  /// No description provided for @signInToContinue.
  ///
  /// In en, this message translates to:
  /// **'Sign in to continue'**
  String get signInToContinue;

  /// No description provided for @signOut.
  ///
  /// In en, this message translates to:
  /// **'Sign out'**
  String get signOut;

  /// No description provided for @signUp.
  ///
  /// In en, this message translates to:
  /// **'Sign Up'**
  String get signUp;

  /// No description provided for @skip.
  ///
  /// In en, this message translates to:
  /// **'Skip'**
  String get skip;

  /// No description provided for @smsNotifications.
  ///
  /// In en, this message translates to:
  /// **'SMS notifications'**
  String get smsNotifications;

  /// No description provided for @stepOf.
  ///
  /// In en, this message translates to:
  /// **'Step {number} of {total} · {title}'**
  String stepOf(Object number, Object total, Object title);

  /// No description provided for @stepOf2.
  ///
  /// In en, this message translates to:
  /// **'Step {index} of {length}'**
  String stepOf2(Object index, Object length);

  /// No description provided for @system.
  ///
  /// In en, this message translates to:
  /// **'System'**
  String get system;

  /// No description provided for @testBuildsOnly.
  ///
  /// In en, this message translates to:
  /// **'Test builds only'**
  String get testBuildsOnly;

  /// No description provided for @textButton.
  ///
  /// In en, this message translates to:
  /// **'Text button'**
  String get textButton;

  /// No description provided for @theHolderSNameIsPartly.
  ///
  /// In en, this message translates to:
  /// **'The holder\'s name is partly hidden to protect their privacy.'**
  String get theHolderSNameIsPartly;

  /// No description provided for @theProviderHasNotConfirmedYour.
  ///
  /// In en, this message translates to:
  /// **'The provider has not confirmed your payment yet. If you completed the payment, it will be confirmed automatically; check your booking again later.'**
  String get theProviderHasNotConfirmedYour;

  /// No description provided for @theQrCodeCouldNotBe.
  ///
  /// In en, this message translates to:
  /// **'The QR code could not be drawn. Show the Reference Number instead.'**
  String get theQrCodeCouldNotBe;

  /// No description provided for @theSecurityCheckCouldNotLoad.
  ///
  /// In en, this message translates to:
  /// **'The security check could not load. Check your connection, then try again.'**
  String get theSecurityCheckCouldNotLoad;

  /// No description provided for @themeMode.
  ///
  /// In en, this message translates to:
  /// **'Theme Mode'**
  String get themeMode;

  /// No description provided for @thisAccountCannotBeDeletedFrom.
  ///
  /// In en, this message translates to:
  /// **'This account cannot be deleted from the app.'**
  String get thisAccountCannotBeDeletedFrom;

  /// No description provided for @thisAnnouncementCouldNotBeLoaded.
  ///
  /// In en, this message translates to:
  /// **'This announcement could not be loaded.'**
  String get thisAnnouncementCouldNotBeLoaded;

  /// No description provided for @thisBookingIsSoItsQr.
  ///
  /// In en, this message translates to:
  /// **'This booking is {status}, so its QR code is no longer used.'**
  String thisBookingIsSoItsQr(Object status);

  /// No description provided for @thisIsADemoReceiptNo.
  ///
  /// In en, this message translates to:
  /// **'This is a demo receipt. No real money was paid.'**
  String get thisIsADemoReceiptNo;

  /// No description provided for @thisPaymentWasRefunded.
  ///
  /// In en, this message translates to:
  /// **'This payment was refunded.'**
  String get thisPaymentWasRefunded;

  /// No description provided for @thisVersionOfQspsIsNo.
  ///
  /// In en, this message translates to:
  /// **'This version of QSPS is no longer supported. Update the app to continue.'**
  String get thisVersionOfQspsIsNo;

  /// No description provided for @timesArePhilippineTime.
  ///
  /// In en, this message translates to:
  /// **'Times are Philippine time.'**
  String get timesArePhilippineTime;

  /// No description provided for @total.
  ///
  /// In en, this message translates to:
  /// **'Total'**
  String get total;

  /// No description provided for @total2.
  ///
  /// In en, this message translates to:
  /// **'Total {totalCentavos}'**
  String total2(Object totalCentavos);

  /// No description provided for @transactionNumber.
  ///
  /// In en, this message translates to:
  /// **'Transaction number'**
  String get transactionNumber;

  /// No description provided for @transactionNumber2.
  ///
  /// In en, this message translates to:
  /// **'Transaction number {transaction}'**
  String transactionNumber2(Object transaction);

  /// No description provided for @travelDocumentOptional.
  ///
  /// In en, this message translates to:
  /// **'Travel document (optional)'**
  String get travelDocumentOptional;

  /// No description provided for @tryAgain.
  ///
  /// In en, this message translates to:
  /// **'Try again'**
  String get tryAgain;

  /// No description provided for @turnOff.
  ///
  /// In en, this message translates to:
  /// **'Turn off'**
  String get turnOff;

  /// No description provided for @turnOnNotifications.
  ///
  /// In en, this message translates to:
  /// **'Turn on notifications'**
  String get turnOnNotifications;

  /// No description provided for @twoStepVerification.
  ///
  /// In en, this message translates to:
  /// **'Two-step verification'**
  String get twoStepVerification;

  /// No description provided for @typeTheCode.
  ///
  /// In en, this message translates to:
  /// **'Type the code'**
  String get typeTheCode;

  /// No description provided for @typeTheCodeInstead.
  ///
  /// In en, this message translates to:
  /// **'Type the code instead'**
  String get typeTheCodeInstead;

  /// No description provided for @unlock.
  ///
  /// In en, this message translates to:
  /// **'Unlock'**
  String get unlock;

  /// No description provided for @unlockWithFingerprintOrFace.
  ///
  /// In en, this message translates to:
  /// **'Unlock with fingerprint or face'**
  String get unlockWithFingerprintOrFace;

  /// No description provided for @updateNow.
  ///
  /// In en, this message translates to:
  /// **'Update now'**
  String get updateNow;

  /// No description provided for @updateRequired.
  ///
  /// In en, this message translates to:
  /// **'Update required'**
  String get updateRequired;

  /// No description provided for @uploading.
  ///
  /// In en, this message translates to:
  /// **'Uploading'**
  String get uploading;

  /// No description provided for @useARecoveryCode.
  ///
  /// In en, this message translates to:
  /// **'Use a recovery code'**
  String get useARecoveryCode;

  /// No description provided for @useAtLeastCharactersWhenYou.
  ///
  /// In en, this message translates to:
  /// **'Use at least {passwordMinLength} characters. When you change it, every other device signed in to your account is signed out. You stay signed in here.'**
  String useAtLeastCharactersWhenYou(Object passwordMinLength);

  /// No description provided for @useAuthenticatorApp.
  ///
  /// In en, this message translates to:
  /// **'Use authenticator app'**
  String get useAuthenticatorApp;

  /// No description provided for @validUntil.
  ///
  /// In en, this message translates to:
  /// **'Valid until {validUntil}'**
  String validUntil(Object validUntil);

  /// No description provided for @verification.
  ///
  /// In en, this message translates to:
  /// **'Verification'**
  String get verification;

  /// No description provided for @verify.
  ///
  /// In en, this message translates to:
  /// **'Verify'**
  String get verify;

  /// No description provided for @verifyADocument.
  ///
  /// In en, this message translates to:
  /// **'Verify a document'**
  String get verifyADocument;

  /// No description provided for @verifyAndTurnOn.
  ///
  /// In en, this message translates to:
  /// **'Verify and turn on'**
  String get verifyAndTurnOn;

  /// No description provided for @verifyMobileNumber.
  ///
  /// In en, this message translates to:
  /// **'Verify mobile number'**
  String get verifyMobileNumber;

  /// No description provided for @verifyNumber.
  ///
  /// In en, this message translates to:
  /// **'Verify number'**
  String get verifyNumber;

  /// No description provided for @viewEReceipt.
  ///
  /// In en, this message translates to:
  /// **'View e-Receipt'**
  String get viewEReceipt;

  /// No description provided for @weAreWaitingForThePayment.
  ///
  /// In en, this message translates to:
  /// **'We are waiting for the payment provider to confirm your payment. This page updates by itself; please do not pay again.'**
  String get weAreWaitingForThePayment;

  /// No description provided for @weCouldNotReachTheServer.
  ///
  /// In en, this message translates to:
  /// **'We could not reach the server just now. Trying again…'**
  String get weCouldNotReachTheServer;

  /// No description provided for @weCouldNotShowTheOn.
  ///
  /// In en, this message translates to:
  /// **'We could not show the {subject} on this phone. You can still download it and open it in another app.'**
  String weCouldNotShowTheOn(Object subject);

  /// No description provided for @weCouldNotTellHowThis.
  ///
  /// In en, this message translates to:
  /// **'We could not tell how this payment went. Check again in a moment.'**
  String get weCouldNotTellHowThis;

  /// No description provided for @weNeedAFewDetailsBefore.
  ///
  /// In en, this message translates to:
  /// **'We need a few details before you can book BOQ services.'**
  String get weNeedAFewDetailsBefore;

  /// No description provided for @welcomeBack.
  ///
  /// In en, this message translates to:
  /// **'Welcome Back'**
  String get welcomeBack;

  /// No description provided for @whatWouldYouLikeToDo.
  ///
  /// In en, this message translates to:
  /// **'What would you like to do today?'**
  String get whatWouldYouLikeToDo;

  /// No description provided for @yes.
  ///
  /// In en, this message translates to:
  /// **'Yes'**
  String get yes;

  /// No description provided for @youAlreadyHaveARequestWaiting.
  ///
  /// In en, this message translates to:
  /// **'You already have a request waiting for a decision. You can send another one once BOQ staff have decided.'**
  String get youAlreadyHaveARequestWaiting;

  /// No description provided for @youCanBookUpToServices.
  ///
  /// In en, this message translates to:
  /// **'You can book up to {kMaxBookingItems} services in one checkout.'**
  String youCanBookUpToServices(Object kMaxBookingItems);

  /// No description provided for @youChoseToPayAtThe.
  ///
  /// In en, this message translates to:
  /// **'You chose to pay at the BOQ cashier. Arrive early: an unpaid booking is cancelled shortly before its slot starts.'**
  String get youChoseToPayAtThe;

  /// No description provided for @yourBookingsPaymentsReceiptsAndIssued.
  ///
  /// In en, this message translates to:
  /// **'Your bookings, payments, receipts and issued documents are kept as government records, shown as \"Deleted user\". Finish or cancel any active booking first.'**
  String get yourBookingsPaymentsReceiptsAndIssued;

  /// No description provided for @yourEmailAddressIsHowYou.
  ///
  /// In en, this message translates to:
  /// **'Your email address is how you sign in, so it cannot be changed here. Changing your mobile number means verifying it again before SMS can use it.'**
  String get yourEmailAddressIsHowYou;

  /// No description provided for @yourServices.
  ///
  /// In en, this message translates to:
  /// **'Your services'**
  String get yourServices;
}

class _AppLocalizationsDelegate
    extends LocalizationsDelegate<AppLocalizations> {
  const _AppLocalizationsDelegate();

  @override
  Future<AppLocalizations> load(Locale locale) {
    return SynchronousFuture<AppLocalizations>(lookupAppLocalizations(locale));
  }

  @override
  bool isSupported(Locale locale) =>
      <String>['en'].contains(locale.languageCode);

  @override
  bool shouldReload(_AppLocalizationsDelegate old) => false;
}

AppLocalizations lookupAppLocalizations(Locale locale) {
  // Lookup logic when only language code is specified.
  switch (locale.languageCode) {
    case 'en':
      return AppLocalizationsEn();
  }

  throw FlutterError(
    'AppLocalizations.delegate failed to load unsupported locale "$locale". This is likely '
    'an issue with the localizations generation tool. Please file an issue '
    'on GitHub with a reproducible sample app and the gen-l10n configuration '
    'that was used.',
  );
}
