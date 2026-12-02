import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/bookings/data/booking_failures.dart';
import 'package:mobile/features/payments/data/payment_failures.dart';
import 'package:mobile/features/payments/data/payments_repository.dart';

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

ResponseBody pdfBody(List<int> bytes, {int status = 200}) {
  return ResponseBody.fromBytes(
    bytes,
    status,
    headers: {
      Headers.contentTypeHeader: ['application/pdf'],
    },
  );
}

(PaymentsRepository, StubAdapter) build(
  Future<ResponseBody> Function(RequestOptions options) handler,
) {
  final dio = Dio(BaseOptions(baseUrl: 'http://localhost:3000/api'));
  final adapter = StubAdapter(handler);
  dio.httpClientAdapter = adapter;
  return (PaymentsRepository(dio), adapter);
}

const checkoutJson = {
  'paymentId': 7,
  'status': 'pending',
  'amountCentavos': 51500,
  'convenienceFeeCentavos': 1500,
  'checkoutUrl': 'https://pay.gateway.example/checkout/abc',
};

const statusJson = {
  'paymentId': 7,
  'bookingId': 41,
  'referenceNumber': 'QSPS-261202-7YLJFX',
  'status': 'succeeded',
  'bookingStatus': 'paid',
  'amountCentavos': 51500,
  'receiptNumber': 'RCP-2026-0007',
};

/// "%PDF-1.4" and a few more bytes.
final List<int> pdfBytes = [...utf8.encode('%PDF-1.4\n'), 1, 2, 3, 4];

void main() {
  group('checkoutChannels', () {
    test('asks for the booking\'s channels and reads them', () async {
      final (repository, adapter) = build(
        (_) async => jsonBody({
          'bookingId': 41,
          'subtotalCentavos': 50000,
          'channels': [
            {
              'code': 'gcash',
              'name': 'GCash',
              'convenienceFeeCentavos': 1500,
              'totalCentavos': 51500,
            },
          ],
        }),
      );

      final checkout = await repository.checkoutChannels(41);

      expect(adapter.last!.method, 'GET');
      expect(
        adapter.last!.uri.path,
        endsWith('/payments/checkout/41/channels'),
      );
      expect(checkout.channels.single.totalCentavos, 51500);
    });

    test('says so when the booking is not the client\'s', () async {
      final (repository, _) = build(
        (_) async => jsonBody({'message': 'Booking not found'}, status: 404),
      );
      await expectLater(
        repository.checkoutChannels(41),
        throwsA(
          isA<BookingFailure>()
              .having((e) => e.message, 'message', 'Booking not found')
              .having((e) => e.status, 'status', 404),
        ),
      );
    });

    test('turns an unreadable answer into one friendly failure', () async {
      final (repository, _) = build((_) async => jsonBody({'nope': true}));
      await expectLater(
        repository.checkoutChannels(41),
        throwsA(
          isA<BookingFailure>().having(
            (e) => e.message,
            'message',
            kUnexpectedAnswerMessage,
          ),
        ),
      );
    });
  });

  group('createPayment', () {
    test('sends the booking, the channel and the idempotency key', () async {
      final (repository, adapter) = build((_) async => jsonBody(checkoutJson));

      final checkout = await repository.createPayment(
        bookingId: 41,
        channelCode: 'gcash',
        idempotencyKey: 'key-1234-abcd',
      );

      final sent = adapter.last!;
      expect(sent.method, 'POST');
      expect(sent.uri.path, endsWith('/payments'));
      expect(sent.headers['Idempotency-Key'], 'key-1234-abcd');
      expect(sent.data, {'bookingId': 41, 'channelCode': 'gcash'});
      expect(checkout.paymentId, 7);
      expect(checkout.checkoutUrl.toString(), contains('pay.gateway.example'));
    });

    test('keeps the server\'s refusal wording', () async {
      final (repository, _) = build(
        (_) async => jsonBody({
          'message': 'This booking is not awaiting payment',
        }, status: 409),
      );
      await expectLater(
        repository.createPayment(
          bookingId: 41,
          channelCode: 'gcash',
          idempotencyKey: 'key-1234-abcd',
        ),
        throwsA(
          isA<BookingFailure>()
              .having(
                (e) => e.message,
                'message',
                'This booking is not awaiting payment',
              )
              .having((e) => e.status, 'status', 409),
        ),
      );
    });

    test('a lost connection says nobody is charged twice', () async {
      final (repository, _) = build(
        (options) async => throw DioException.connectionError(
          requestOptions: options,
          reason: 'offline',
        ),
      );
      await expectLater(
        repository.createPayment(
          bookingId: 41,
          channelCode: 'gcash',
          idempotencyKey: 'key-1234-abcd',
        ),
        throwsA(isA<PaymentNetworkFailure>()),
      );
    });
  });

  group('paymentStatus', () {
    test('reads the payment as the server reports it', () async {
      final (repository, adapter) = build((_) async => jsonBody(statusJson));

      final payment = await repository.paymentStatus(7);

      expect(adapter.last!.method, 'GET');
      expect(adapter.last!.uri.path, endsWith('/payments/7'));
      expect(payment.isPaid, isTrue);
      expect(payment.receiptNumber, 'RCP-2026-0007');
    });

    test('sends nothing that could change the payment', () async {
      final (repository, adapter) = build((_) async => jsonBody(statusJson));
      await repository.paymentStatus(7);
      expect(adapter.last!.data, isNull);
    });

    test('a payment of someone else answers not found', () async {
      final (repository, _) = build(
        (_) async => jsonBody({'message': 'Payment not found'}, status: 404),
      );
      await expectLater(
        repository.paymentStatus(7),
        throwsA(isA<BookingFailure>().having((e) => e.status, 'status', 404)),
      );
    });
  });

  group('receipt', () {
    test('downloads the PDF and names the file after the receipt', () async {
      final (repository, adapter) = build((_) async => pdfBody(pdfBytes));

      final file = await repository.receipt(
        paymentId: 7,
        receiptNumber: 'RCP-2026-0007',
      );

      expect(adapter.last!.uri.path, endsWith('/payments/7/receipt'));
      expect(adapter.last!.responseType, ResponseType.bytes);
      expect(file.fileName, 'RCP-2026-0007.pdf');
      expect(file.bytes, pdfBytes);
    });

    test('a receipt number cannot leave the folder it is saved in', () async {
      final (repository, _) = build((_) async => pdfBody(pdfBytes));
      final file = await repository.receipt(
        paymentId: 7,
        receiptNumber: '../../etc/passwd',
      );
      expect(file.fileName, isNot(contains('/')));
      expect(file.fileName, isNot(contains('..')));
      expect(file.fileName, endsWith('.pdf'));
    });

    test('refuses an answer that is not a PDF', () async {
      final (repository, _) = build(
        (_) async => pdfBody(utf8.encode('<html>Not a receipt</html>')),
      );
      await expectLater(
        repository.receipt(paymentId: 7, receiptNumber: 'RCP-2026-0007'),
        throwsA(
          isA<BookingFailure>().having(
            (e) => e.message,
            'message',
            kUnexpectedAnswerMessage,
          ),
        ),
      );
    });

    test('a receipt that does not exist yet says to check again', () async {
      final (repository, _) = build(
        (_) async => ResponseBody.fromString(
          jsonEncode({'message': 'Receipt not found'}),
          404,
          headers: {
            Headers.contentTypeHeader: [Headers.jsonContentType],
          },
        ),
      );
      await expectLater(
        repository.receipt(paymentId: 7, receiptNumber: 'RCP-2026-0007'),
        throwsA(
          isA<BookingFailure>()
              .having(
                (e) => e.message,
                'message',
                contains('not available yet'),
              )
              .having((e) => e.status, 'status', 404),
        ),
      );
    });

    test(
      'reads the server\'s wording out of a refusal sent as bytes',
      () async {
        final (repository, _) = build(
          (_) async => ResponseBody.fromString(
            jsonEncode({'message': 'Your account is not allowed to do this.'}),
            403,
            headers: {
              Headers.contentTypeHeader: [Headers.jsonContentType],
            },
          ),
        );
        await expectLater(
          repository.receipt(paymentId: 7, receiptNumber: 'RCP-2026-0007'),
          throwsA(
            isA<BookingFailure>().having(
              (e) => e.message,
              'message',
              'Your account is not allowed to do this.',
            ),
          ),
        );
      },
    );

    test('a lost connection is reported as one', () async {
      final (repository, _) = build(
        (options) async => throw DioException.connectionError(
          requestOptions: options,
          reason: 'offline',
        ),
      );
      await expectLater(
        repository.receipt(paymentId: 7, receiptNumber: 'RCP-2026-0007'),
        throwsA(isA<PaymentNetworkFailure>()),
      );
    });
  });
}
