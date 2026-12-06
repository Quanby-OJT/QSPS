import 'dart:async';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/network/network_status.dart';
import 'package:mobile/services/api/api_client.dart';

/// A connectivity source the test drives.
class FakeConnectivity implements ConnectivitySource {
  FakeConnectivity({this.initial = true});

  final bool initial;
  final controller = StreamController<bool>.broadcast();

  @override
  Future<bool> hasNetwork() async => initial;

  @override
  Stream<bool> get changes => controller.stream;
}

/// Answers every request with 200, or fails it as "no answer" while [down].
class FakeAdapter implements HttpClientAdapter {
  bool down = false;

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    if (down) {
      throw DioException.connectionError(
        requestOptions: options,
        reason: 'no route to host',
      );
    }
    return ResponseBody.fromString(
      '{}',
      200,
      headers: {
        Headers.contentTypeHeader: [Headers.jsonContentType],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}

void main() {
  late FakeConnectivity connectivity;
  late FakeAdapter adapter;
  late Dio dio;
  late ProviderContainer container;

  ProviderContainer build({bool initial = true}) {
    connectivity = FakeConnectivity(initial: initial);
    adapter = FakeAdapter();
    dio = Dio(BaseOptions(baseUrl: 'http://server.test'))
      ..httpClientAdapter = adapter;
    final c = ProviderContainer(
      overrides: [
        connectivitySourceProvider.overrideWithValue(connectivity),
        dioProvider.overrideWithValue(dio),
      ],
    );
    addTearDown(c.dispose);
    // Keep the controller alive, as the banner does in the app.
    c.listen(isOfflineProvider, (_, _) {});
    return c;
  }

  Future<void> settle() => Future<void>.delayed(Duration.zero);

  test('online by default', () async {
    container = build();
    await settle();
    expect(container.read(isOfflineProvider), isFalse);
  });

  test('offline when the phone starts with no network', () async {
    container = build(initial: false);
    await settle();
    expect(container.read(isOfflineProvider), isTrue);
  });

  test('follows the phone losing and regaining its network', () async {
    container = build();
    await settle();

    connectivity.controller.add(false);
    await settle();
    expect(container.read(isOfflineProvider), isTrue);

    connectivity.controller.add(true);
    await settle();
    expect(container.read(isOfflineProvider), isFalse);
  });

  test('a request with no answer marks the app offline; the next answer '
      'brings it back', () async {
    container = build();
    await settle();

    adapter.down = true;
    await expectLater(dio.get<Object?>('/x'), throwsA(isA<DioException>()));
    expect(container.read(isOfflineProvider), isTrue);
    expect(container.read(networkStatusProvider).deviceOnline, isTrue);

    adapter.down = false;
    await dio.get<Object?>('/x');
    expect(container.read(isOfflineProvider), isFalse);
  });

  test('a refusal from the server is not offline', () async {
    final options = RequestOptions(path: '/x');
    final refusal = DioException.badResponse(
      statusCode: 404,
      requestOptions: options,
      response: Response<Object?>(requestOptions: options, statusCode: 404),
    );
    expect(ReachabilityInterceptor.isNoAnswer(refusal), isFalse);
  });

  test('timeouts and connection errors count as no answer', () {
    final options = RequestOptions(path: '/x');
    for (final type in [
      DioExceptionType.connectionError,
      DioExceptionType.connectionTimeout,
      DioExceptionType.receiveTimeout,
      DioExceptionType.sendTimeout,
    ]) {
      expect(
        ReachabilityInterceptor.isNoAnswer(
          DioException(requestOptions: options, type: type),
        ),
        isTrue,
        reason: '$type',
      );
    }
    expect(
      ReachabilityInterceptor.isNoAnswer(
        DioException(requestOptions: options, type: DioExceptionType.cancel),
      ),
      isFalse,
    );
  });

  test('the phone reconnecting clears a failed request', () async {
    container = build();
    await settle();
    adapter.down = true;
    await expectLater(dio.get<Object?>('/x'), throwsA(isA<DioException>()));
    expect(container.read(isOfflineProvider), isTrue);

    connectivity.controller.add(true);
    await settle();
    expect(container.read(isOfflineProvider), isFalse);
  });

  test('without a client (widget tests) only connectivity counts', () async {
    connectivity = FakeConnectivity(initial: false);
    final c = ProviderContainer(
      overrides: [connectivitySourceProvider.overrideWithValue(connectivity)],
    );
    addTearDown(c.dispose);
    c.listen(isOfflineProvider, (_, _) {});
    await settle();
    expect(c.read(isOfflineProvider), isTrue);
  });
}
