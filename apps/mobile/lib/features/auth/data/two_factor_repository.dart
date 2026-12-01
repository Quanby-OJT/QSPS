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

  /// A 6-digit code the server emails on request.
  emailCode,
}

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

  /// Asks the server to email a sign-in code.
  Future<void> sendEmailCode() async {
    await _dio.post(ApiConstants.twoFactorSendOtp, data: <String, dynamic>{});
  }
}

final twoFactorRepositoryProvider = Provider<TwoFactorRepository>((ref) {
  return TwoFactorRepository(
    ref.watch(dioProvider),
    ref.watch(secureStorageProvider),
  );
});
