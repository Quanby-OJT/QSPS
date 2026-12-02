import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/push/data/device_tokens_repository.dart';

/// Answers every request with [status] and remembers the last one.
class StubAdapter implements HttpClientAdapter {
  StubAdapter(this.status);

  final int status;
  RequestOptions? last;

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    last = options;
    return ResponseBody.fromString(
      jsonEncode(status < 400 ? {'ok': true} : {'message': 'Forbidden'}),
      status,
      headers: {
        Headers.contentTypeHeader: [Headers.jsonContentType],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}

(DeviceTokensRepository, StubAdapter) build(int status) {
  final dio = Dio(BaseOptions(baseUrl: 'http://localhost:3000/api'));
  final adapter = StubAdapter(status);
  dio.httpClientAdapter = adapter;
  return (DeviceTokensRepository(dio), adapter);
}

void main() {
  const token = 'fcm-token-0123456789abcdef';

  test('registers the token in the request body, never in the URL', () async {
    final (repository, adapter) = build(200);

    await repository.register(platform: 'android', token: token);

    final request = adapter.last!;
    expect(request.method, 'POST');
    expect(request.uri.path, endsWith('/me/device-tokens'));
    expect(request.uri.toString(), isNot(contains(token)));
    expect(request.data, {'platform': 'android', 'token': token});
  });

  test('removes the token with its own call', () async {
    final (repository, adapter) = build(200);

    await repository.remove(token);

    final request = adapter.last!;
    expect(request.method, 'POST');
    expect(request.uri.path, endsWith('/me/device-tokens/remove'));
    expect(request.data, {'token': token});
  });

  test('a refusal reaches the caller, who retries later', () async {
    final (repository, _) = build(403);

    expect(
      repository.register(platform: 'ios', token: token),
      throwsA(isA<DioException>()),
    );
  });
}
