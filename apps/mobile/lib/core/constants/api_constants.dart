import 'package:flutter/foundation.dart';

/// Backend endpoints, resolved from build-time configuration.
///
/// The `API_BASE_URL` value used to come from a bundled `.env` asset
/// with a hard-coded `http://10.0.2.2:3000/api` fallback. Two problems: the
/// `.env` shipped inside every APK in cleartext, and a release built without
/// configuration silently pointed at a non-TLS address instead of failing.
///
/// Configuration now arrives via `--dart-define`, which is compiled in rather
/// than bundled as a readable asset:
///
/// ```bash
/// flutter build apk --release \
///   --dart-define=API_BASE_URL=https://api.example.com/api \
///   --dart-define=API_VERSION=v1
/// ```
class ApiConstants {
  ApiConstants._();

  /// Raw compile-time value. Empty when the define was not supplied.
  static const String _baseUrl = String.fromEnvironment('API_BASE_URL');

  static const String apiVersion = String.fromEnvironment(
    'API_VERSION',
    defaultValue: 'v1',
  );

  /// Base URL for the backend.
  ///
  /// Throws in release when unset. There is deliberately no fallback: a
  /// silent default is how a production build ends up talking plaintext to
  /// somebody's laptop address. Debug builds fall back to the local
  /// emulator's or simulator's host address so local work needs no extra
  /// flags.
  static String get baseUrl {
    if (_baseUrl.isNotEmpty) {
      // A real check, not an `assert`: asserts are stripped from release
      // builds, so an assert here would be absent from the only mode it
      // claims to guard. The release manifest denies cleartext anyway, but
      // failing loudly at startup beats every request dying obscurely later.
      if (kReleaseMode && !_baseUrl.startsWith('https://')) {
        throw StateError(
          'API_BASE_URL must be https:// in release builds — got "$_baseUrl". '
          'Release builds deny cleartext traffic, so a plain-http endpoint '
          'cannot work.',
        );
      }
      return _baseUrl;
    }

    if (kReleaseMode) {
      throw StateError(
        'API_BASE_URL was not provided at build time. Rebuild with '
        '--dart-define=API_BASE_URL=https://<your-api-host>/api',
      );
    }

    // Debug/profile only: how a local emulator reaches the host machine.
    // The Android emulator uses its 10.0.2.2 alias; the iOS simulator shares
    // the Mac's network, so it uses localhost. A physical phone reaches
    // neither and needs API_BASE_URL.
    final host = defaultTargetPlatform == TargetPlatform.iOS
        ? 'localhost'
        : '10.0.2.2';
    return 'http://$host:3000/api';
  }

  static String get versionedUrl => '$baseUrl/$apiVersion';

  // Auth endpoints (Better Auth - no envelope)
  static String get signIn => '$versionedUrl/auth/sign-in/email';
  static String get signUp => '$versionedUrl/auth/sign-up/email';
  static String get signOut => '$versionedUrl/auth/sign-out';
  static String get getSession => '$versionedUrl/auth/get-session';
  static String get sendVerificationEmail =>
      '$versionedUrl/auth/send-verification-email';
  static String get requestPasswordReset =>
      '$versionedUrl/auth/request-password-reset';
  static String get twoFactorVerifyTotp =>
      '$versionedUrl/auth/two-factor/verify-totp';
  static String get twoFactorVerifyBackupCode =>
      '$versionedUrl/auth/two-factor/verify-backup-code';
  static String get twoFactorSendOtp =>
      '$versionedUrl/auth/two-factor/send-otp';
  static String get twoFactorVerifyOtp =>
      '$versionedUrl/auth/two-factor/verify-otp';

  // QSPS API (plain JSON, no envelope)
  static String get supportContacts => '$versionedUrl/support/contacts';
  static String get meProfile => '$versionedUrl/me/profile';
  static String get mePrivacyNotice => '$versionedUrl/me/privacy-notice';
  static String get activeAnnouncement => '$versionedUrl/announcements/active';

  // App version check (MOB-6)
  static String get minVersion => '$versionedUrl/mobile/min-version';

  // Account deletion (AUTH-5)
  static String get meAccountDeletion => '$versionedUrl/me/account/deletion';
  static String get meAccountDelete => '$versionedUrl/me/account/delete';

  // Push notifications (MOB-5)
  static String get deviceTokens => '$versionedUrl/me/device-tokens';
  static String get removeDeviceToken =>
      '$versionedUrl/me/device-tokens/remove';

  // Booking (MOB-2)
  static String get servicesAvailable => '$versionedUrl/services/available';
  static String get locationsAvailable => '$versionedUrl/locations/available';
  static String get scheduleAvailability =>
      '$versionedUrl/schedules/availability';
  static String get bookings => '$versionedUrl/bookings';
  static String get bookingPolicies => '$versionedUrl/bookings/policies';
  static String get bookingForm => '$versionedUrl/bookings/form';
  static String get bookingFormUploads => '$versionedUrl/bookings/form-uploads';
  static String get unpaidBooking => '$versionedUrl/bookings/unpaid';
  static String rescheduleBookingItem(int bookingId, int bookingItemId) =>
      '$versionedUrl/bookings/$bookingId/items/$bookingItemId/reschedule';

  // Payments (MOB-3)
  static String get payments => '$versionedUrl/payments';
  static String paymentStatus(int paymentId) =>
      '$versionedUrl/payments/$paymentId';
  static String paymentReceipt(int paymentId) =>
      '$versionedUrl/payments/$paymentId/receipt';
  static String checkoutChannels(int bookingId) =>
      '$versionedUrl/payments/checkout/$bookingId/channels';

  // History, documents and verification (MOB-4)
  static String bookingDetails(int bookingId) =>
      '$versionedUrl/bookings/$bookingId/details';
  static String get myDocuments => '$versionedUrl/certificates/mine';
  static String documentPdf(int documentId) =>
      '$versionedUrl/certificates/documents/$documentId/pdf';
  static String documentVerification(String token) =>
      '$versionedUrl/certificates/verify/$token';
  static String get legacyDocumentVerification =>
      '$versionedUrl/certificates/legacy-verify';
  static String get documentVerificationByNumber =>
      '$versionedUrl/certificates/verify';
  static String receiptVerification(String token) =>
      '$versionedUrl/receipts/verify/$token';
}
