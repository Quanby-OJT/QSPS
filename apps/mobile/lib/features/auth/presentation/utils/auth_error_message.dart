import 'package:dio/dio.dart';
import 'package:mobile/shared/utils/app_error_message.dart';

/// Maps an auth failure to a fixed, user-facing string.
///
/// Errors used to be rendered with `error.toString()`, and the Dio branch fell
/// back to `error.message`, which embeds the host and port it tried to reach.
/// That put internal infrastructure on a user's screen, and into any
/// screenshot they send to support.
///
/// Every branch below returns a fixed string. Nothing derived from the
/// exception is interpolated, so there is no path by which a URL, a stack
/// frame or a server's raw text can reach the UI.
///
/// Connection problems use the app-wide text from [networkErrorMessage]
/// (RON-269); only answers the server gave are mapped here, because sign-in
/// has its own rules (one message for every credential failure).
String authErrorMessage(Object? error) {
  if (error is DioException) {
    switch (error.type) {
      case DioExceptionType.badResponse:
      case DioExceptionType.unknown:
        return _fromCode(error.response?.data) ??
            _fromStatus(error.response?.statusCode);
      case DioExceptionType.connectionTimeout:
      case DioExceptionType.sendTimeout:
      case DioExceptionType.receiveTimeout:
      case DioExceptionType.connectionError:
      case DioExceptionType.badCertificate:
      case DioExceptionType.cancel:
        return networkErrorMessage(error);
    }
  }

  return appErrorMessage(error);
}

/// AUTH-3 refusals the user can act on, matched by the server's error code.
/// The text is fixed here; the server's own message is never shown.
String? _fromCode(Object? body) {
  if (body is! Map) return null;
  switch (body['code']) {
    case 'CAPTCHA_FAILED':
      return 'Please complete the security check and try again.';
    case 'INVALID_CODE':
    case 'INVALID_BACKUP_CODE':
      return 'That code is not correct. Check it and try again.';
    case 'OTP_HAS_EXPIRED':
      return 'That code has expired. Ask for a new one.';
    case 'TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE':
      return 'Too many wrong tries. Ask for a new code.';
    case 'INVALID_TWO_FACTOR_COOKIE':
      return 'Your sign-in took too long. Go back and sign in again.';
    case 'EMAIL_NOT_VERIFIED':
      return 'Please verify your email first. We sent you a link: open it, '
          'then sign in.';
    case 'ACCOUNT_LOCKED':
      return 'Too many failed sign-ins. This account is locked for a while. '
          'Please try again later.';
  }
  return null;
}

/// Status-based text. Deliberately coarse: the distinctions a user can act on
/// are "your credentials", "slow down", and "not your fault".
String _fromStatus(int? status) {
  if (status == null) return 'Something went wrong. Please try again.';

  if (status == 401 || status == 403) {
    // Same string for both, and for a missing account: a distinct message per
    // case is an account-enumeration oracle, exactly as in the reset flow.
    return 'Incorrect email or password.';
  }
  if (status == 409) return 'That email is already registered.';
  if (status == 422 || status == 400) {
    return 'Please check the details you entered.';
  }
  if (status == 429) {
    return 'Too many attempts. Please wait a moment and try again.';
  }
  if (status >= 500) {
    return 'The server is having trouble. Please try again shortly.';
  }

  return 'Something went wrong. Please try again.';
}
