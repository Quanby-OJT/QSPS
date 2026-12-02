import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/features/app_version/data/min_version.dart';
import 'package:mobile/services/api/api_client.dart';

/// Reads the public minimum-version endpoint. It needs no session, because an
/// app that is too old may not be able to sign in.
class AppVersionRepository {
  AppVersionRepository(this._dio);

  final Dio _dio;

  /// The oldest builds allowed, or null when the server sent nothing usable.
  Future<MinVersion?> fetch() async {
    final response = await _dio.get(ApiConstants.minVersion);
    final body = response.data;
    if (response.statusCode == 200 && body is Map<String, dynamic>) {
      return MinVersion.fromJson(body);
    }
    return null;
  }
}

final appVersionRepositoryProvider = Provider<AppVersionRepository>((ref) {
  return AppVersionRepository(ref.watch(dioProvider));
});
