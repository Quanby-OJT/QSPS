import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/features/auth/data/models/session_model.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/storage/secure_storage_service.dart';

/// The ways a user can pass the second step of sign-in (AUTH-2).
enum TwoFactorMethod {
  /// The 6-digit code from an authenticator app.
  authenticator,

  /// One of the single-use recovery codes saved when MFA was turned on.
  recoveryCode,

  /// A 6-digit one-time code the server sends on request: by email, or by
  /// text message when the account chose SMS for sign-in codes.
  emailCode,
}

/// What turning on the authenticator returns: the link authenticator apps
/// read (shown as a QR code and a setup key) and the recovery codes.
class AuthenticatorEnrolment {
  const AuthenticatorEnrolment({
    required this.totpUri,
    required this.recoveryCodes,
  });

  /// An `otpauth://totp/...` link.
  final String totpUri;
  final List<String> recoveryCodes;

  /// The base32 key inside [totpUri], for typing into an authenticator app.
  String get setupKey => Uri.tryParse(totpUri)?.queryParameters['secret'] ?? '';
}

/// Better Auth endpoints for managing two-step verification while signed in.
class _TwoFactorSettingsPaths {
  _TwoFactorSettingsPaths._();

  static String get _base => '${ApiConstants.versionedUrl}/auth/two-factor';
  static String get enable => '$_base/enable';
  static String get disable => '$_base/disable';
  static String get generateBackupCodes => '$_base/generate-backup-codes';
}

List<String> _codesFrom(Object? value) =>
    value is List ? value.whereType<String>().toList() : const [];

/// Finishes a sign-in that stopped at "two-step verification required".
///
/// [AuthRepository.signIn] throws `TwoFactorRequiredException` after the
/// password is accepted; the server has then set a short-lived challenge cookie
/// that the Dio cookie jar keeps. Every call here rides on that cookie, which
/// is why none of them needs the email or the password again.
class TwoFactorRepository {
  TwoFactorRepository(this._dio, this._storage);

  final Dio _dio;
  final SecureStorageService _storage;

  String _path(TwoFactorMethod method) {
    switch (method) {
      case TwoFactorMethod.authenticator:
        return ApiConstants.twoFactorVerifyTotp;
      case TwoFactorMethod.recoveryCode:
        return ApiConstants.twoFactorVerifyBackupCode;
      case TwoFactorMethod.emailCode:
        return ApiConstants.twoFactorVerifyOtp;
    }
  }

  /// Checks [code] and, when it is right, returns the signed-in session.
  ///
  /// A wrong code throws a [DioException] like any other failed auth call, so
  /// `authErrorMessage` turns it into text.
  Future<SessionModel> verify({
    required String code,
    required TwoFactorMethod method,
  }) async {
    final response = await _dio.post(_path(method), data: {'code': code});

    final body = response.data;
    if (response.statusCode == 200 && body is Map<String, dynamic>) {
      final session = SessionModel.fromAuthResponse(body);
      await _storage.setSessionToken(session.session.token);
      return session;
    }
    throw StateError('Unexpected two-factor response');
  }

  /// Asks the server to send a one-time sign-in code. The server picks the
  /// channel the account chose: email, or a text message.
  Future<void> sendEmailCode() async {
    await _dio.post(ApiConstants.twoFactorSendOtp, data: <String, dynamic>{});
  }

  // Settings, for a signed-in user. Failures are left as [DioException]s for
  // the screen to turn into text.

  /// Step 1 of turning on the authenticator: checks [password] and returns
  /// the key and recovery codes. Nothing is on until [confirmAuthenticator].
  Future<AuthenticatorEnrolment> startAuthenticator(String password) async {
    final response = await _dio.post(
      _TwoFactorSettingsPaths.enable,
      data: {'password': password},
    );
    final body = response.data;
    if (body is Map && body['totpURI'] is String) {
      return AuthenticatorEnrolment(
        totpUri: body['totpURI'] as String,
        recoveryCodes: _codesFrom(body['backupCodes']),
      );
    }
    throw StateError('Unexpected two-factor enable response');
  }

  /// Step 2: the first code from the authenticator app turns two-step
  /// verification on. The server replaces the session; the cookie jar keeps
  /// the new one and the stored token is updated to match.
  Future<void> confirmAuthenticator(String code) async {
    final response = await _dio.post(
      ApiConstants.twoFactorVerifyTotp,
      data: {'code': code},
    );
    final body = response.data;
    if (body is Map && body['token'] is String) {
      await _storage.setSessionToken(body['token'] as String);
    }
  }

  /// Turns two-step verification off. Needs the password again.
  Future<void> disable(String password) async {
    await _dio.post(
      _TwoFactorSettingsPaths.disable,
      data: {'password': password},
    );
  }

  /// New recovery codes. The old ones stop working.
  Future<List<String>> regenerateRecoveryCodes(String password) async {
    final response = await _dio.post(
      _TwoFactorSettingsPaths.generateBackupCodes,
      data: {'password': password},
    );
    final body = response.data;
    final codes = body is Map ? _codesFrom(body['backupCodes']) : <String>[];
    if (codes.isEmpty) {
      throw StateError('Unexpected recovery codes response');
    }
    return codes;
  }
}

final twoFactorRepositoryProvider = Provider<TwoFactorRepository>((ref) {
  return TwoFactorRepository(
    ref.watch(dioProvider),
    ref.watch(secureStorageProvider),
  );
});
