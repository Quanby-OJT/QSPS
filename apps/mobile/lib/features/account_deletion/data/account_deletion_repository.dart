import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/services/api/api_client.dart';

/// What the Delete account screen needs to know (AUTH-5).
class AccountDeletionInfo {
  const AccountDeletionInfo({
    required this.allowed,
    required this.hasPassword,
    required this.recentSignInMinutes,
  });

  /// Only client accounts can delete themselves.
  final bool allowed;

  /// True when the password must be entered; false for SMS-code-only accounts.
  final bool hasPassword;

  /// How recent the sign-in must be when there is no password.
  final int recentSignInMinutes;

  factory AccountDeletionInfo.fromJson(Map<String, dynamic> json) {
    final minutes = json['recentSignInMinutes'];
    return AccountDeletionInfo(
      allowed: json['allowed'] == true,
      hasPassword: json['hasPassword'] == true,
      recentSignInMinutes: minutes is num ? minutes.toInt() : 10,
    );
  }
}

/// A deletion the server refused, with the message to show.
class AccountDeletionFailure implements Exception {
  const AccountDeletionFailure(this.message);
  final String message;

  @override
  String toString() => message;
}

const _offlineMessage =
    "Couldn't delete your account. Check your connection and try again.";

String _messageFrom(Object? body) {
  if (body is Map && body['message'] is String) {
    return body['message'] as String;
  }
  return _offlineMessage;
}

/// Talks to `/me/account/deletion` and `/me/account/delete` (AUTH-5).
class AccountDeletionRepository {
  AccountDeletionRepository(this._dio);

  final Dio _dio;

  Future<AccountDeletionInfo> info() async {
    final response = await _dio.get(ApiConstants.meAccountDeletion);
    final body = response.data;
    if (response.statusCode == 200 && body is Map<String, dynamic>) {
      return AccountDeletionInfo.fromJson(body);
    }
    throw StateError('Unexpected account deletion response');
  }

  /// Deletes the signed-in account. [password] is needed when the account
  /// has one. Throws [AccountDeletionFailure] with the server's message.
  Future<void> deleteAccount({String? password}) async {
    try {
      final response = await _dio.post(
        ApiConstants.meAccountDelete,
        data: {'confirm': 'DELETE', 'password': ?password},
      );
      if (response.statusCode != 200) {
        throw AccountDeletionFailure(_messageFrom(response.data));
      }
    } on DioException catch (error) {
      throw AccountDeletionFailure(_messageFrom(error.response?.data));
    }
  }
}

final accountDeletionRepositoryProvider = Provider<AccountDeletionRepository>((
  ref,
) {
  return AccountDeletionRepository(ref.watch(dioProvider));
});

final accountDeletionInfoProvider =
    FutureProvider.autoDispose<AccountDeletionInfo>((ref) {
      return ref.watch(accountDeletionRepositoryProvider).info();
    });
