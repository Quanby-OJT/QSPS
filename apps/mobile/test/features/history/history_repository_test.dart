import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/bookings/data/booking_failures.dart';
import 'package:mobile/features/history/data/history_failures.dart';
import 'package:mobile/features/history/data/history_repository.dart';

import 'samples.dart';

/// Answers every request from [handler] and remembers the last one.
class StubAdapter implements HttpClientAdapter {
  StubAdapter(this.handler);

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

ResponseBody jsonBody(Object? body, {int status = 200}) {
  return ResponseBody.fromString(
    jsonEncode(body),
    status,
    headers: {
      Headers.contentTypeHeader: [Headers.jsonContentType],
    },
  );
}

ResponseBody bytesBody(List<int> bytes, {int status = 200}) {
  return ResponseBody.fromBytes(
    bytes,
    status,
    headers: {
      Headers.contentTypeHeader: ['application/pdf'],
    },
  );
}

(HistoryRepository, StubAdapter) build(
  Future<ResponseBody> Function(RequestOptions options) handler,
) {
  final dio = Dio(BaseOptions(baseUrl: 'http://localhost:3000/api'));
  final adapter = StubAdapter(handler);
  dio.httpClientAdapter = adapter;
  return (HistoryRepository(dio), adapter);
}

/// "%PDF-1.4" and a few more bytes.
final List<int> pdfBytes = [...utf8.encode('%PDF-1.4\n'), 1, 2, 3, 4];

void main() {
  group('lists and details', () {
    test('asks for the client\'s bookings', () async {
      final (repository, adapter) = build(
        (_) async => jsonBody({
          'bookings': [summaryJson()],
        }),
      );

      final body = await repository.myBookings();

      expect(adapter.last!.method, 'GET');
      expect(adapter.last!.uri.path, endsWith('/bookings'));
      expect((body as Map)['bookings'], hasLength(1));
    });

    test('asks for one booking\'s details', () async {
      final (repository, adapter) = build((_) async => jsonBody(detailJson()));

      await repository.bookingDetail(98);

      expect(adapter.last!.uri.path, endsWith('/bookings/98/details'));
    });

    test('asks for the client\'s documents', () async {
      final (repository, adapter) = build(
        (_) async => jsonBody({'documents': <Object?>[]}),
      );

      await repository.myDocuments();

      expect(adapter.last!.uri.path, endsWith('/certificates/mine'));
    });

    test('keeps the server\'s own words for a refusal', () async {
      final (repository, _) = build(
        (_) async => jsonBody({'message': 'Booking not found'}, status: 404),
      );

      await expectLater(
        repository.bookingDetail(98),
        throwsA(
          isA<BookingFailure>()
              .having((e) => e.message, 'message', 'Booking not found')
              .having((e) => e.status, 'status', 404),
        ),
      );
    });

    test('no answer at all is a lost connection', () async {
      final (repository, _) = build(
        (options) async => throw DioException(
          requestOptions: options,
          type: DioExceptionType.connectionError,
        ),
      );

      await expectLater(
        repository.myBookings(),
        throwsA(isA<HistoryNetworkFailure>()),
      );
    });
  });

  group('documentPdf', () {
    test(
      'fetches the owner\'s PDF and names the file after its number',
      () async {
        final (repository, adapter) = build((_) async => bytesBody(pdfBytes));

        final file = await repository.documentPdf(
          documentId: 12,
          documentNumber: 'PEC-MNL-000012',
        );

        expect(
          adapter.last!.uri.path,
          endsWith('/certificates/documents/12/pdf'),
        );
        expect(file.fileName, 'PEC-MNL-000012.pdf');
        expect(file.bytes, Uint8List.fromList(pdfBytes));
      },
    );

    test('a document number can never name a path', () async {
      final (repository, _) = build((_) async => bytesBody(pdfBytes));

      final file = await repository.documentPdf(
        documentId: 12,
        documentNumber: '../../etc/passwd',
      );

      expect(file.fileName, '______etc_passwd.pdf');
    });

    test('refuses an answer that is not a PDF', () async {
      final (repository, _) = build(
        (_) async => bytesBody(utf8.encode('<html>error</html>')),
      );

      await expectLater(
        repository.documentPdf(documentId: 12, documentNumber: 'X'),
        throwsA(
          isA<BookingFailure>().having(
            (e) => e.message,
            'message',
            kUnexpectedAnswerMessage,
          ),
        ),
      );
    });

    test(
      'a document that is not the client\'s says it is not available',
      () async {
        final (repository, _) = build(
          (_) async => bytesBody(
            utf8.encode(jsonEncode({'message': 'Document not found'})),
            status: 404,
          ),
        );

        await expectLater(
          repository.documentPdf(documentId: 12, documentNumber: 'X'),
          throwsA(
            isA<BookingFailure>()
                .having(
                  (e) => e.message,
                  'message',
                  'This document is not available.',
                )
                .having((e) => e.status, 'status', 404),
          ),
        );
      },
    );

    test('reads another refusal out of the bytes', () async {
      final (repository, _) = build(
        (_) async => bytesBody(
          utf8.encode(jsonEncode({'message': 'Your account is not allowed.'})),
          status: 403,
        ),
      );

      await expectLater(
        repository.documentPdf(documentId: 12, documentNumber: 'X'),
        throwsA(
          isA<BookingFailure>().having(
            (e) => e.message,
            'message',
            'Your account is not allowed.',
          ),
        ),
      );
    });

    test('no answer at all is a lost connection', () async {
      final (repository, _) = build(
        (options) async => throw DioException(
          requestOptions: options,
          type: DioExceptionType.connectionTimeout,
        ),
      );

      await expectLater(
        repository.documentPdf(documentId: 12, documentNumber: 'X'),
        throwsA(isA<HistoryNetworkFailure>()),
      );
    });
  });
}
