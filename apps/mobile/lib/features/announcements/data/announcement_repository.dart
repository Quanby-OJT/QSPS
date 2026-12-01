import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/features/announcements/data/active_announcement.dart';
import 'package:mobile/services/api/api_client.dart';

/// Reads the public announcement endpoint. It needs no session.
class AnnouncementRepository {
  AnnouncementRepository(this._dio);

  final Dio _dio;

  /// The announcement to show now, or null when there is none.
  Future<ActiveAnnouncement?> fetchActive() async {
    final response = await _dio.get(ApiConstants.activeAnnouncement);
    final body = response.data;
    if (response.statusCode == 200 && body is Map<String, dynamic>) {
      return ActiveAnnouncement.fromJson(body);
    }
    // The server answers `null` when nothing is showing.
    return null;
  }
}

final announcementRepositoryProvider = Provider<AnnouncementRepository>((ref) {
  return AnnouncementRepository(ref.watch(dioProvider));
});
