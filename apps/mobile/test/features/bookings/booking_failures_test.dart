import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/bookings/data/booking_failures.dart';

void main() {
  group('bookingFailureFromBody', () {
    test('keeps the server message as it is', () {
      final failure = bookingFailureFromBody(409, {
        'message':
            'You already have a booking awaiting payment (BOQ-1). '
            'Pay or cancel it before booking again.',
      });
      expect(failure, isNot(isA<BookingSlotFailure>()));
      expect(failure.status, 409);
      expect(failure.message, startsWith('You already have a booking'));
    });

    // RON-250: the typed one-active-booking refusal.
    test('ACTIVE_BOOKING_EXISTS names the active booking', () {
      final failure = bookingFailureFromBody(409, {
        'defined': true,
        'code': 'ACTIVE_BOOKING_EXISTS',
        'status': 409,
        'message': 'You already have a booking awaiting payment (BOQ-1).',
        'data': {
          'bookingId': 12,
          'referenceNumber': 'BOQ-1',
          'reason': 'unpaid',
        },
      });
      expect(failure, isA<BookingActiveFailure>());
      final active = failure as BookingActiveFailure;
      expect(active.bookingId, 12);
      expect(active.referenceNumber, 'BOQ-1');
      expect(active.isUnpaid, isTrue);
      expect(active.title, 'You have a booking awaiting payment.');
      expect(active.message, startsWith('You already have a booking'));
    });

    test('an upcoming active booking has its own heading', () {
      final failure = bookingFailureFromBody(409, {
        'code': 'ACTIVE_BOOKING_EXISTS',
        'message': 'You already have an upcoming appointment (BOQ-2).',
        'data': {
          'bookingId': 15,
          'referenceNumber': 'BOQ-2',
          'reason': 'upcoming',
        },
      });
      expect(
        (failure as BookingActiveFailure).title,
        'You have an upcoming appointment.',
      );
    });

    test('a slot refusal names the slot', () {
      final failure = bookingFailureFromBody(409, {
        'message': 'The slot you chose for Physical Examination is full.',
        'data': {'scheduleSlotId': 77},
      });
      expect(failure, isA<BookingSlotFailure>());
      expect((failure as BookingSlotFailure).scheduleSlotId, 77);
    });

    test('questionnaire problems come before the slot', () {
      final failure = bookingFailureFromBody(400, {
        'message': 'Some answers need fixing',
        'data': {
          'scheduleSlotId': 77,
          'serviceId': 3,
          'fieldErrors': {'11': 'This question is required', '12': 5},
        },
      });
      expect(failure, isA<BookingFormFailure>());
      final form = failure as BookingFormFailure;
      expect(form.serviceId, 3);
      expect(form.scheduleSlotId, 77);
      expect(form.fieldErrors, {'11': 'This question is required'});
      expect(form.formChanged, isFalse);
    });

    test('a changed questionnaire is flagged', () {
      final failure = bookingFailureFromBody(409, {
        'message': 'The questions changed. Please check your answers.',
        'data': {'scheduleSlotId': 77, 'formChanged': true},
      });
      expect(failure, isA<BookingFormFailure>());
      expect((failure as BookingFormFailure).formChanged, isTrue);
    });

    test('input validation issues win over the generic message', () {
      final failure = bookingFailureFromBody(400, {
        'message': 'Input validation failed',
        'data': {
          'issues': [
            {'message': 'Choose a different schedule slot to reschedule'},
          ],
        },
      });
      expect(failure.message, 'Choose a different schedule slot to reschedule');
    });

    test('a body with no message gets a plain one', () {
      expect(bookingFailureFromBody(401, null).message, contains('Sign in'));
      expect(bookingFailureFromBody(403, '').message, contains('not allowed'));
      expect(bookingFailureFromBody(429, {}).message, contains('Too many'));
      expect(bookingFailureFromBody(500, {}).message, 'Request failed (500).');
    });
  });

  group('bookingFailureFrom', () {
    DioException dio({Response<Object?>? response, DioExceptionType? type}) {
      return DioException(
        requestOptions: RequestOptions(path: '/x'),
        response: response,
        type: type ?? DioExceptionType.badResponse,
      );
    }

    test('no answer at all is a network failure', () {
      expect(
        bookingFailureFrom(dio(type: DioExceptionType.connectionError)),
        isA<BookingNetworkFailure>(),
      );
      expect(
        bookingFailureFrom(dio(type: DioExceptionType.receiveTimeout)),
        isA<BookingNetworkFailure>(),
      );
    });

    test('an answer is read from its body', () {
      final failure = bookingFailureFrom(
        dio(
          response: Response<Object?>(
            requestOptions: RequestOptions(path: '/x'),
            statusCode: 409,
            data: {
              'message': 'Full',
              'data': {'scheduleSlotId': 4},
            },
          ),
        ),
      );
      expect(failure, isA<BookingSlotFailure>());
      expect(failure.message, 'Full');
    });

    test('a failure passes through unchanged', () {
      const original = BookingFailure('Nope');
      expect(identical(bookingFailureFrom(original), original), isTrue);
    });

    test('anything else gets a plain message', () {
      expect(bookingFailureFrom(StateError('x')).message, isNotEmpty);
    });
  });
}
