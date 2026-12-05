import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/profile/data/account_failure.dart';
import 'package:mobile/features/profile/data/account_repository.dart';
import 'package:mobile/services/storage/secure_storage_service.dart';

/// Answers every request from [handler] and remembers them.
class _StubAdapter implements HttpClientAdapter {
  _StubAdapter(this.handler);

  final ResponseBody Function(RequestOptions options) handler;
  final requests = <RequestOptions>[];

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    requests.add(options);
    return handler(options);
  }

  @override
  void close({bool force = false}) {}
}

class _MemoryStorage extends SecureStorageService {
  String? token;

  @override
  Future<void> setSessionToken(String value) async => token = value;
}

ResponseBody _json(Object? body, {int status = 200}) => ResponseBody.fromString(
  jsonEncode(body),
  status,
  headers: {
    Headers.contentTypeHeader: [Headers.jsonContentType],
  },
);

void main() {
  late _MemoryStorage storage;

  (AccountRepository, _StubAdapter) build(
    ResponseBody Function(RequestOptions options) handler,
  ) {
    final dio = Dio(BaseOptions(baseUrl: 'http://localhost:3000/api'));
    final adapter = _StubAdapter(handler);
    dio.httpClientAdapter = adapter;
    return (AccountRepository(dio, storage), adapter);
  }

  setUp(() => storage = _MemoryStorage());

  group('changePassword', () {
    test('signs out other devices and keeps the new session token', () async {
      final (repo, adapter) = build(
        (_) => _json({
          'token': 'new-session-token',
          'user': {'id': 'u1'},
        }),
      );

      await repo.changePassword(
        currentPassword: 'OldPass#2026',
        newPassword: 'NewPass#2026',
      );

      final request = adapter.requests.single;
      expect(request.method, 'POST');
      expect(request.path, endsWith('/auth/change-password'));
      expect(request.data, {
        'currentPassword': 'OldPass#2026',
        'newPassword': 'NewPass#2026',
        'revokeOtherSessions': true,
      });
      expect(storage.token, 'new-session-token');
    });

    test('server refusals become fixed sentences', () async {
      Future<String> messageFor(int status, Map<String, Object?> body) async {
        final (repo, _) = build((_) => _json(body, status: status));
        try {
          await repo.changePassword(currentPassword: 'a', newPassword: 'b');
        } on AccountFailure catch (failure) {
          return failure.message;
        }
        fail('expected a failure');
      }

      expect(
        await messageFor(400, {'code': 'INVALID_PASSWORD'}),
        AccountErrorText.wrongCurrentPassword,
      );
      expect(
        await messageFor(400, {'code': 'PASSWORD_TOO_SHORT'}),
        AccountErrorText.passwordTooShort,
      );
      expect(
        await messageFor(400, {'code': 'PASSWORD_REUSED'}),
        AccountErrorText.passwordReused,
      );
      expect(await messageFor(429, {}), AccountErrorText.tooManyAttempts);
    });
  });
}
