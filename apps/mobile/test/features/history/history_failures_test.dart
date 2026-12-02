import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/bookings/data/booking_failures.dart';
import 'package:mobile/features/history/data/history_failures.dart';
import 'package:mobile/shared/utils/pdf_bytes.dart';

DioException refusal(int status, Object? data) {
  final options = RequestOptions(path: '/x');
  return DioException(
    requestOptions: options,
    response: Response<Object?>(
      requestOptions: options,
      statusCode: status,
      data: data,
    ),
    type: DioExceptionType.badResponse,
  );
}

void main() {
  group('historyFailureFrom', () {
    test('no answer is a lost connection', () {
      final failure = historyFailureFrom(
        DioException(
          requestOptions: RequestOptions(path: '/x'),
          type: DioExceptionType.connectionError,
        ),
      );
      expect(failure, isA<HistoryNetworkFailure>());
      expect(serverUnreachable(failure), isTrue);
    });

    test('keeps the server\'s own words', () {
      final failure = historyFailureFrom(
        refusal(404, {'message': 'Booking not found'}),
      );
      expect(failure.message, 'Booking not found');
      expect(failure.status, 404);
    });

    test('passes a failure through unchanged', () {
      const original = BookingFailure('Already clear', status: 409);
      expect(identical(historyFailureFrom(original), original), isTrue);
    });

    test('anything else is a plain "try again"', () {
      expect(
        historyFailureFrom(StateError('boom')).message,
        'Something went wrong. Please try again.',
      );
    });
  });

  group('serverUnreachable', () {
    test('a server error means the saved copy is the best answer', () {
      expect(serverUnreachable(const BookingFailure('x', status: 500)), isTrue);
      expect(serverUnreachable(const BookingFailure('x', status: 503)), isTrue);
    });

    test('a refusal does not', () {
      for (final status in [400, 401, 403, 404, 409, 429]) {
        expect(
          serverUnreachable(BookingFailure('x', status: status)),
          isFalse,
          reason: '$status is an answer, not an outage',
        );
      }
      expect(serverUnreachable(const BookingFailure('x')), isFalse);
    });
  });

  group('pdf helpers', () {
    test('looksLikePdf checks the first four bytes', () {
      expect(looksLikePdf(utf8.encode('%PDF-1.7')), isTrue);
      expect(looksLikePdf(utf8.encode('<html>')), isFalse);
      expect(looksLikePdf(const [0x25, 0x50]), isFalse);
      expect(looksLikePdf(const []), isFalse);
    });

    test('safeFileName keeps only safe characters', () {
      expect(safeFileName('PEC-MNL-000012'), 'PEC-MNL-000012');
      expect(safeFileName('a b/c.pdf'), 'a_b_c_pdf');
      expect(safeFileName(''), 'document');
      expect(safeFileName('', fallback: 'receipt'), 'receipt');
    });

    test('refusalBody reads JSON out of bytes and passes other data on', () {
      expect(refusalBody(utf8.encode(jsonEncode({'message': 'No'}))), {
        'message': 'No',
      });
      expect(refusalBody(utf8.encode('not json')), isNull);
      expect(refusalBody({'message': 'Already parsed'}), {
        'message': 'Already parsed',
      });
    });
  });
}
