import 'package:mobile/core/constants/api_constants.dart';

/// Endpoints used by the Account screens (profile edit, password, mobile
/// number and SMS settings). Kept next to the feature instead of in the
/// app-wide constants file.
class AccountEndpoints {
  AccountEndpoints._();

  static String get _base => ApiConstants.versionedUrl;

  /// Better Auth: change the password of the signed-in account.
  static String get changePassword => '$_base/auth/change-password';

  /// Mobile number, verification and SMS preferences.
  static String get smsSettings => '$_base/me/sms';
  static String get smsRequestCode => '$_base/me/sms/request-code';
  static String get smsVerifyCode => '$_base/me/sms/verify-code';
  static String get smsPreferences => '$_base/me/sms/preferences';
}
