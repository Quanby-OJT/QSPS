import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/features/profile/data/account_endpoints.dart';
import 'package:mobile/features/profile/data/account_failure.dart';
import 'package:mobile/features/profile/data/sms_settings.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/storage/secure_storage_service.dart';

/// Password and mobile-number settings of the signed-in account.
///
/// Every method throws an [AccountFailure] with a sentence ready to show.
class AccountRepository {
  AccountRepository(this._dio, this._storage);

  final Dio _dio;
  final SecureStorageService _storage;

  SmsSettings _parseSettings(Response<dynamic> response) {
    final body = response.data;
    if (response.statusCode == 200 && body is Map<String, dynamic>) {
      return SmsSettings.fromJson(body);
    }
    throw const AccountFailure('Something went wrong. Please try again.');
  }

  /// Changes the password.
  ///
  /// Other devices are signed out, as on the web; this device gets a new
  /// session cookie in the same answer, so the user stays signed in here.
  Future<void> changePassword({
    required String currentPassword,
    required String newPassword,
  }) async {
    try {
      final response = await _dio.post(
        AccountEndpoints.changePassword,
        data: {
          'currentPassword': currentPassword,
          'newPassword': newPassword,
          'revokeOtherSessions': true,
        },
      );
      final body = response.data;
      if (body is Map && body['token'] is String) {
        await _storage.setSessionToken(body['token'] as String);
      }
    } catch (error) {
      throw accountFailureFrom(
        error,
        byCode: const {
          'INVALID_PASSWORD': AccountErrorText.wrongCurrentPassword,
          'PASSWORD_TOO_SHORT': AccountErrorText.passwordTooShort,
          'PASSWORD_TOO_LONG': AccountErrorText.passwordTooLong,
          'PASSWORD_REUSED': AccountErrorText.passwordReused,
          'CREDENTIAL_ACCOUNT_NOT_FOUND': AccountErrorText.noPassword,
        },
        byStatus: const {429: AccountErrorText.tooManyAttempts},
      );
    }
  }

  Future<SmsSettings> smsSettings() async {
    try {
      return _parseSettings(await _dio.get(AccountEndpoints.smsSettings));
    } catch (error) {
      throw accountFailureFrom(error);
    }
  }

  /// Texts a 6-digit code to [mobile] (already normalised).
  Future<void> requestSmsCode(String mobile) async {
    try {
      await _dio.post(
        AccountEndpoints.smsRequestCode,
        data: {'mobile': mobile},
      );
    } catch (error) {
      throw accountFailureFrom(
        error,
        byStatus: const {
          400: AccountErrorText.smsInvalidNumber,
          409: AccountErrorText.smsNumberLocked,
          429: AccountErrorText.smsTooManyCodes,
          503: AccountErrorText.smsUnavailable,
        },
      );
    }
  }

  /// Confirms the code texted by [requestSmsCode].
  Future<SmsSettings> verifySmsCode(String code) async {
    try {
      return _parseSettings(
        await _dio.post(AccountEndpoints.smsVerifyCode, data: {'code': code}),
      );
    } catch (error) {
      throw accountFailureFrom(
        error,
        byStatus: const {
          400: AccountErrorText.smsWrongCode,
          429: AccountErrorText.tooManyAttempts,
        },
      );
    }
  }

  /// Saves SMS notifications and where sign-in codes go. Changing the
  /// channel needs [password].
  Future<SmsSettings> updateSmsPreferences({
    required bool smsNotificationsEnabled,
    required SignInCodeChannel signInCodeChannel,
    String? password,
  }) async {
    try {
      return _parseSettings(
        await _dio.put(
          AccountEndpoints.smsPreferences,
          data: {
            'smsNotificationsEnabled': smsNotificationsEnabled,
            'mfaOtpChannel': signInCodeChannel.toJson(),
            'password': ?password,
          },
        ),
      );
    } catch (error) {
      throw accountFailureFrom(
        error,
        byMessage: const {
          'Your password is incorrect': AccountErrorText.wrongPassword,
          'Confirm your password': AccountErrorText.confirmPassword,
          'Confirm your password to change where sign-in codes are sent':
              AccountErrorText.confirmPassword,
          'Verify your mobile number first': AccountErrorText.smsVerifyFirst,
          'Set up two-factor authentication first':
              AccountErrorText.smsNeedsTwoFactor,
        },
        byStatus: const {429: AccountErrorText.tooManyAttempts},
      );
    }
  }
}

final accountRepositoryProvider = Provider<AccountRepository>((ref) {
  return AccountRepository(
    ref.watch(dioProvider),
    ref.watch(secureStorageProvider),
  );
});
