import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/bookings/data/booking_cart.dart';
import 'package:mobile/features/bookings/data/booking_failures.dart';
import 'package:mobile/features/bookings/data/bookings_repository.dart';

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

const bookingJson = {
  'id': 41,
  'referenceNumber': 'BOQ-2026-000041',
  'status': 'pending_payment',
  'totalCentavos': 50000,
  'holdExpiresAt': '2026-12-01T10:00:00.000Z',
  'payOnsite': false,
  'items': [
    {
      'id': 1,
      'serviceId': 3,
      'serviceName': 'Physical Examination',
      'locationId': 2,
      'locationName': 'Manila',
      'scheduleSlotId': 10,
      'startsAt': '2026-12-02T00:00:00.000Z',
      'endsAt': '2026-12-02T02:00:00.000Z',
      'feeCentavos': 50000,
      'rescheduleCount': 0,
      'status': 'booked',
    },
  ],
};

(BookingsRepository, StubAdapter) build(
  Future<ResponseBody> Function(RequestOptions options) handler,
) {
  final dio = Dio(BaseOptions(baseUrl: 'http://localhost:3000/api'));
  final adapter = StubAdapter(handler);
  dio.httpClientAdapter = adapter;
  return (BookingsRepository(dio), adapter);
}

void main() {
  group('createBooking', () {
    test(
      'sends the items, the accepted policies and the idempotency key',
      () async {
        final (repository, adapter) = build((_) async => jsonBody(bookingJson));

        final booking = await repository.createBooking(
          items: const [
            CheckoutItem(scheduleSlotId: 10),
            CheckoutItem(
              scheduleSlotId: 20,
              form: CheckedForm(formTemplateId: 7, answers: {'5': 'hello'}),
            ),
          ],
          acceptedPolicyDocumentIds: const [9],
          idempotencyKey: 'key-1234-abcd',
        );

        expect(booking.referenceNumber, 'BOQ-2026-000041');
        final sent = adapter.last!;
        expect(sent.method, 'POST');
        expect(sent.path, endsWith('/bookings'));
        expect(sent.headers['Idempotency-Key'], 'key-1234-abcd');
        expect(sent.data, {
          'items': [
            {'scheduleSlotId': 10},
            {
              'scheduleSlotId': 20,
              'form': {
                'formTemplateId': 7,
                'answers': {'5': 'hello'},
              },
            },
          ],
          'acceptedPolicyDocumentIds': [9],
        });
      },
    );

    test(
      'a full slot comes back as a slot failure with the server text',
      () async {
        final (repository, _) = build(
          (_) async => jsonBody({
            'message': 'The slot you chose for Yellow Card is full.',
            'data': {'scheduleSlotId': 20},
          }, status: 409),
        );

        await expectLater(
          repository.createBooking(
            items: const [CheckoutItem(scheduleSlotId: 20)],
            acceptedPolicyDocumentIds: const [],
            idempotencyKey: 'key-1234-abcd',
          ),
          throwsA(
            isA<BookingSlotFailure>()
                .having((f) => f.scheduleSlotId, 'scheduleSlotId', 20)
                .having((f) => f.message, 'message', contains('is full')),
          ),
        );
      },
    );

    test('a lost connection is a network failure', () async {
      final (repository, _) = build(
        (options) async => throw DioException(
          requestOptions: options,
          type: DioExceptionType.connectionError,
        ),
      );

      await expectLater(
        repository.createBooking(
          items: const [CheckoutItem(scheduleSlotId: 20)],
          acceptedPolicyDocumentIds: const [],
          idempotencyKey: 'key-1234-abcd',
        ),
        throwsA(isA<BookingNetworkFailure>()),
      );
    });

    test('an unreadable answer is a plain failure, not a crash', () async {
      final (repository, _) = build((_) async => jsonBody({'id': 'x'}));

      await expectLater(
        repository.createBooking(
          items: const [CheckoutItem(scheduleSlotId: 20)],
          acceptedPolicyDocumentIds: const [],
          idempotencyKey: 'key-1234-abcd',
        ),
        throwsA(
          isA<BookingFailure>().having(
            (f) => f.message,
            'message',
            kUnexpectedAnswerMessage,
          ),
        ),
      );
    });
  });

  group('rescheduleItem', () {
    test('posts the new slot to the item with a key', () async {
      final (repository, adapter) = build((_) async => jsonBody(bookingJson));

      await repository.rescheduleItem(
        bookingId: 41,
        bookingItemId: 1,
        scheduleSlotId: 55,
        idempotencyKey: 'key-5678-efgh',
      );

      final sent = adapter.last!;
      expect(sent.path, endsWith('/bookings/41/items/1/reschedule'));
      expect(sent.headers['Idempotency-Key'], 'key-5678-efgh');
      expect(sent.data, {'scheduleSlotId': 55});
    });
  });

  group('reading', () {
    test(
      'slot availability asks for the service, location and month',
      () async {
        final (repository, adapter) = build(
          (_) async => jsonBody([
            {
              'id': 5,
              'startsAt': '2026-12-02T00:00:00.000Z',
              'endsAt': '2026-12-02T02:00:00.000Z',
              'remainingCapacity': 2,
              'isAvailable': true,
            },
          ]),
        );

        final slots = await repository.slotAvailability(
          serviceId: 3,
          locationId: 2,
          month: '2026-12',
        );

        expect(slots.single.remainingCapacity, 2);
        expect(adapter.last!.queryParameters, {
          'serviceId': 3,
          'locationId': 2,
          'month': '2026-12',
        });
      },
    );

    test('a service with no questionnaire gives null', () async {
      final (repository, _) = build((_) async => jsonBody(null));
      expect(await repository.bookingForm(3), isNull);
    });

    test('no unpaid booking gives null', () async {
      final (repository, _) = build((_) async => jsonBody(null));
      expect(await repository.unpaidBooking(), isNull);
    });

    test('an unpaid booking is read', () async {
      final (repository, _) = build((_) async => jsonBody(bookingJson));
      final booking = await repository.unpaidBooking();
      expect(booking?.id, 41);
    });
  });
}
