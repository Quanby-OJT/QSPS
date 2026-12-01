/// The Privacy Notice shown at registration (Data Privacy Act, RA 10173).
///
/// Both values are copies of what the web app and the backend use, and a test
/// (test/core/constants/privacy_notice_constants_test.dart) fails if they drift:
///
/// - [version] is PRIVACY_NOTICE_VERSION in
///   packages/contracts/src/common/privacy-notice.ts. The backend refuses a
///   sign-up that does not send exactly this value.
/// - [text] is PRIVACY_NOTICE_TEXT in
///   apps/web/features/auth/privacy-notice/lib/privacy-notice.ts.
///
/// When the notice changes, change the web text and the contracts version
/// first, then update both here.
class PrivacyNoticeConstants {
  PrivacyNoticeConstants._();

  static const String version = '2026-11-16';

  static const String text =
      'The Bureau of Quarantine collects your name, email, mobile number, '
      'birth date, nationality, and gender to create your account, schedule '
      'and process the services you book, and issue your documents, as '
      'allowed by the Data Privacy Act of 2012 (RA 10173). Your data is kept '
      "only as long as BOQ's retention policy requires and is used only for "
      'the services you request.';
}
