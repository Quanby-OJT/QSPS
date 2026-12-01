import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/core/constants/captcha_constants.dart';
import 'package:mobile/services/api/api_client.dart';

/// Asks the server to email a password-reset link.
///
/// The link opens the web app's reset page; the new password is set there.
class PasswordResetRepository {
  PasswordResetRepository(this._dio);

  final Dio _dio;

  /// Better Auth answers the same whether or not the address has an account,
  /// so a success here never says whether one exists. The request needs a
  /// CAPTCHA token (AUTH-3), sent in the same header as sign-in.
  Future<void> requestReset({
    required String email,
    String? captchaToken,
  }) async {
    await _dio.post(
      ApiConstants.requestPasswordReset,
      data: {'email': email},
      options: captchaToken == null || captchaToken.isEmpty
          ? null
          : Options(headers: {CaptchaConstants.header: captchaToken}),
    );
  }
}

final passwordResetRepositoryProvider = Provider<PasswordResetRepository>((
  ref,
) {
  return PasswordResetRepository(ref.watch(dioProvider));
});
