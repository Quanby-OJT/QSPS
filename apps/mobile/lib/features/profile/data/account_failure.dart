import 'package:dio/dio.dart';
import 'package:mobile/shared/utils/app_error_message.dart';

/// A refused or failed Account action, with a fixed sentence to show.
///
/// The message is always chosen here, from the HTTP status, the server's
/// error code, or an exact match against a known server sentence. Server text
/// is never shown as it arrives, so nothing unexpected reaches the screen.
class AccountFailure implements Exception {
  const AccountFailure(this.message, {this.status});

  final String message;

  /// The HTTP status of the refusal, when there was an answer.
  final int? status;

  @override
  String toString() => message;
}

/// Turns [error] into an [AccountFailure].
///
/// Lookup order for an answer from the server: [byCode] (Better Auth's
/// `code`), [byMessage] (the exact server sentence), [byStatus], then the
/// app-wide text for the status. Connection problems use the app-wide text.
AccountFailure accountFailureFrom(
  Object? error, {
  Map<String, String> byCode = const {},
  Map<String, String> byMessage = const {},
  Map<int, String> byStatus = const {},
}) {
  if (error is AccountFailure) return error;
  if (error is! DioException) return AccountFailure(appErrorMessage(error));

  final response = error.response;
  final hasAnswer =
      response != null &&
      (error.type == DioExceptionType.badResponse ||
          error.type == DioExceptionType.unknown);
  if (!hasAnswer) return AccountFailure(networkErrorMessage(error));

  final status = response.statusCode;
  final body = response.data;
  if (body is Map) {
    final code = body['code'];
    if (code is String && byCode.containsKey(code)) {
      return AccountFailure(byCode[code]!, status: status);
    }
    final message = body['message'];
    if (message is String && byMessage.containsKey(message.trim())) {
      return AccountFailure(byMessage[message.trim()]!, status: status);
    }
  }
  if (status != null && byStatus.containsKey(status)) {
    return AccountFailure(byStatus[status]!, status: status);
  }
  return AccountFailure(statusErrorMessage(status), status: status);
}

/// A failed two-step verification settings change (turn on, confirm the
/// first code, turn off, new recovery codes).
AccountFailure twoFactorSettingsFailure(Object? error) => accountFailureFrom(
  error,
  byCode: const {
    'INVALID_PASSWORD': AccountErrorText.wrongPassword,
    'INVALID_CODE': AccountErrorText.twoFactorWrongCode,
    'INVALID_TWO_FACTOR_AUTHENTICATION': AccountErrorText.twoFactorWrongCode,
    'TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE': AccountErrorText.tooManyAttempts,
  },
  byMessage: const {
    'Two-factor authentication is required for staff accounts and cannot be '
            'turned off.':
        AccountErrorText.twoFactorStaff,
  },
  byStatus: const {
    403: AccountErrorText.twoFactorForbidden,
    429: AccountErrorText.tooManyAttempts,
  },
);

/// The sentences the Account screens show, in one place for tests.
class AccountErrorText {
  AccountErrorText._();

  static const wrongPassword = 'That password is not correct.';
  static const wrongCurrentPassword = 'Your current password is not correct.';
  static const passwordTooShort = 'Use at least 8 characters.';
  static const passwordTooLong = 'Use at most 128 characters.';
  static const passwordReused = 'Choose a password you have not used recently.';
  static const noPassword =
      'This account signs in without a password, so there is none to change.';
  static const tooManyAttempts =
      'Too many attempts. Please wait a moment and try again.';

  static const smsInvalidNumber =
      'Enter a valid mobile number, like 0917 123 4567 or +63 917 123 4567.';
  static const smsNumberLocked =
      'Sign-in codes go to this number. Switch them to email in Two-step '
      'verification before changing it.';
  static const smsTooManyCodes =
      'Too many SMS code requests. Please try again in 15 minutes.';
  static const smsUnavailable =
      'Text messages are unavailable right now. Please try again later.';
  static const smsWrongCode =
      'That code is wrong or has expired. Check it or ask for a new one.';
  static const smsTooManyWrongCodes =
      'Too many wrong tries. Ask for a new code.';
  static const smsVerifyFirst = 'Verify your mobile number first.';
  static const smsNeedsTwoFactor =
      'Turn on two-step verification first, then choose SMS for sign-in codes.';
  static const confirmPassword = 'Confirm your password to make this change.';

  static const twoFactorWrongCode =
      'That code is not correct. Check the time on your phone and try again.';
  static const twoFactorStaff =
      'Two-step verification is required for staff accounts and cannot be '
      'turned off.';
  static const twoFactorForbidden =
      'You are not allowed to change sign-in security settings.';

  static const profileMobileLocked =
      'Sign-in codes go to your mobile number. Switch them to email in '
      'Two-step verification before changing it.';
}
