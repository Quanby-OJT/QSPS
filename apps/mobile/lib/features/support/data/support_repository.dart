import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/features/support/data/support_contacts.dart';
import 'package:mobile/services/api/api_client.dart';

/// Reads the public support endpoint. It needs no session, so the Help screen
/// also works before sign-in.
class SupportRepository {
  SupportRepository(this._dio);

  final Dio _dio;

  Future<SupportContacts> fetchContacts() async {
    final response = await _dio.get(ApiConstants.supportContacts);
    final body = response.data;
    if (response.statusCode == 200 && body is Map<String, dynamic>) {
      return SupportContacts.fromJson(body);
    }
    // A 200 with no usable body means nothing is published.
    return const SupportContacts();
  }
}

final supportRepositoryProvider = Provider<SupportRepository>((ref) {
  return SupportRepository(ref.watch(dioProvider));
});
