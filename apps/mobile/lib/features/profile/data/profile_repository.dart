import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/features/profile/data/client_profile.dart';
import 'package:mobile/services/api/api_client.dart';

/// Talks to the profile endpoints of the QSPS API (`/me/profile`,
/// `/me/privacy-notice`). The session cookie in the shared Dio client is what
/// tells the server who is asking.
class ProfileRepository {
  ProfileRepository(this._dio);

  final Dio _dio;

  ClientProfile _parse(Response<dynamic> response) {
    final body = response.data;
    if (response.statusCode == 200 && body is Map<String, dynamic>) {
      return ClientProfile.fromJson(body);
    }
    throw StateError('Unexpected profile response');
  }

  Future<ClientProfile> getProfile() async {
    return _parse(await _dio.get(ApiConstants.meProfile));
  }

  /// Saves the five profile fields. The server removes spaces and dashes from
  /// the mobile number and checks every field again.
  Future<ClientProfile> updateProfile({
    required String name,
    required String mobile,
    required String birthDate,
    required String nationality,
    required String gender,
  }) async {
    return _parse(
      await _dio.put(
        ApiConstants.meProfile,
        data: {
          'name': name,
          'mobile': mobile,
          'birthDate': birthDate,
          'nationality': nationality,
          'gender': gender,
        },
      ),
    );
  }

  /// Records that the user accepted [version] of the Privacy Notice.
  Future<ClientProfile> acceptPrivacyNotice(String version) async {
    return _parse(
      await _dio.post(
        ApiConstants.mePrivacyNotice,
        data: {'privacyNoticeVersion': version},
      ),
    );
  }
}

final profileRepositoryProvider = Provider<ProfileRepository>((ref) {
  return ProfileRepository(ref.watch(dioProvider));
});
