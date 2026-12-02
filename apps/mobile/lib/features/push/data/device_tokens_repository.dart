import 'package:dio/dio.dart';
import 'package:mobile/core/constants/api_constants.dart';

/// The phone's push token on the server (MOB-5): `POST /me/device-tokens` and
/// `POST /me/device-tokens/remove`, both under `account.profile:manage`.
///
/// The token is a delivery address. It is sent in the request body only, never
/// in a URL, and never logged.
class DeviceTokensRepository {
  DeviceTokensRepository(this._dio);

  final Dio _dio;

  /// Registers [token] for the signed-in user. [platform] is `android` or
  /// `ios`. Throws a [DioException] when the server cannot be reached or
  /// refuses; the caller retries on the next launch or sign-in.
  Future<void> register({
    required String platform,
    required String token,
  }) async {
    await _dio.post<Object?>(
      ApiConstants.deviceTokens,
      data: {'platform': platform, 'token': token},
    );
  }

  /// Stops pushes to [token] for the signed-in user.
  Future<void> remove(String token) async {
    await _dio.post<Object?>(
      ApiConstants.removeDeviceToken,
      data: {'token': token},
    );
  }
}
