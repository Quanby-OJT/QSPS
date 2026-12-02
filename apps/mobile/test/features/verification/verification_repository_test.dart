import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/bookings/data/booking_failures.dart';
import 'package:mobile/features/history/data/history_failures.dart';
import 'package:mobile/features/verification/data/verification_failures.dart';
import 'package:mobile/features/verification/data/verification_repository.dart';

import 'fakes.dart';

class _Stub implements HttpClientAdapter {
  _Stub(this.handler);

  final Future<ResponseBody> Function(RequestOptions options) handler;
  RequestOptions? last;

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) {
    last = options;
    return handler(options);
  }

  @override
  void close({bool force = false}) {}
}

ResponseBody _json(Object? body, {int status = 200}) => ResponseBody.fromString(
  jsonEncode(body),
  status,
  headers: {
    Headers.contentTypeHeader: [Headers.jsonContentType],
  },
);

(VerificationRepository, _Stub) _build(
  Future<ResponseBody> Function(RequestOptions options) handler,
) {
  final dio = Dio(BaseOptions(baseUrl: 'http://localhost:3000/api'));
  final stub = _Stub(handler);
  dio.httpClientAdapter = stub;
  return (VerificationRepository(dio), stub);
}

void main() {
  test('asks for a document by its token', () async {
    final (repository, stub) = _build((_) async => _json(verificationJson()));

    final document = await repository.byToken(token);

    expect(stub.last!.method, 'GET');
    expect(stub.last!.uri.path, endsWith('/certificates/verify/$token'));
    expect(document.documentNumber, 'PEC-MNL-000012');
  });

  test('asks about an old-system document with what its QR holds', () async {
    final (repository, stub) = _build((_) async => _json(verificationJson()));

    await repository.byOtherContent('BOQ|2019|000123');

    expect(stub.last!.uri.path, endsWith('/certificates/legacy-verify'));
    expect(stub.last!.uri.queryParameters, {'content': 'BOQ|2019|000123'});
  });

  test('asks for a document by its number and code', () async {
    final (repository, stub) = _build((_) async => _json(verificationJson()));

    await repository.byNumberAndCode(
      documentNumber: 'PEC-MNL-000012',
      code: 'QrStUv12',
    );

    expect(stub.last!.uri.path, endsWith('/certificates/verify'));
    expect(stub.last!.uri.queryParameters, {
      'documentNumber': 'PEC-MNL-000012',
      'code': 'QrStUv12',
    });
  });

  test('asks for an e-Receipt by its token', () async {
    final (repository, stub) = _build(
      (_) async => _json(receiptVerificationJson()),
    );

    final receipt = await repository.receiptByToken('R' * 22);

    expect(stub.last!.uri.path, endsWith('/receipts/verify/${'R' * 22}'));
    expect(receipt.receiptNumber, 'QSPS-R-261202-000033');
  });

  test('an unknown e-Receipt is "not found"', () async {
    final (repository, _) = _build(
      (_) async => _json({'message': 'Not Found'}, status: 404),
    );

    await expectLater(
      repository.receiptByToken('R' * 22),
      throwsA(isA<VerificationNotFound>()),
    );
  });

  test(
    'an unknown code is "not found", whatever the server words it as',
    () async {
      final (repository, _) = _build(
        (_) async => _json({'message': 'Not Found'}, status: 404),
      );

      await expectLater(
        repository.byToken(token),
        throwsA(isA<VerificationNotFound>()),
      );
    },
  );

  test('too many checks says to wait', () async {
    final (repository, _) = _build(
      (_) async => _json({'message': 'ThrottlerException'}, status: 429),
    );

    await expectLater(
      repository.byToken(token),
      throwsA(isA<VerificationRateLimited>()),
    );
  });

  test('a server error keeps the server\'s status', () async {
    final (repository, _) = _build(
      (_) async => _json({'message': 'Bad gateway'}, status: 502),
    );

    await expectLater(
      repository.byToken(token),
      throwsA(isA<BookingFailure>().having((e) => e.status, 'status', 502)),
    );
  });

  test('no answer at all is a lost connection', () async {
    final (repository, _) = _build(
      (options) async => throw DioException(
        requestOptions: options,
        type: DioExceptionType.connectionError,
      ),
    );

    await expectLater(
      repository.byToken(token),
      throwsA(isA<HistoryNetworkFailure>()),
    );
  });

  test('an answer that is not a document is refused', () async {
    final (repository, _) = _build((_) async => _json({'ok': true}));

    await expectLater(
      repository.byToken(token),
      throwsA(
        isA<BookingFailure>().having(
          (e) => e.message,
          'message',
          kUnexpectedAnswerMessage,
        ),
      ),
    );
  });
}
