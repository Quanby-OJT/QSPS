import 'dart:async';

import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/bookings/data/booking_failures.dart';
import 'package:mobile/shared/utils/app_error_message.dart';

DioException _dio(DioExceptionType type, {int? status, Object? data}) {
  final options = RequestOptions(path: 'http://10.0.2.2:3000/api/v1/x');
  return DioException(
    requestOptions: options,
    type: type,
    message: 'Connection refused at 10.0.2.2:3000',
    response: status == null
        ? null
        : Response(requestOptions: options, statusCode: status, data: data),
  );
}

void main() {
  // RON-269 AC3: network/server errors are friendly, never raw.
  test('connection problems have fixed sentences', () {
    expect(
      appErrorMessage(_dio(DioExceptionType.connectionError)),
      AppErrorText.offline,
    );
    expect(
      appErrorMessage(_dio(DioExceptionType.receiveTimeout)),
      AppErrorText.timeout,
    );
    expect(
      appErrorMessage(_dio(DioExceptionType.badCertificate)),
      AppErrorText.insecure,
    );
    expect(appErrorMessage(TimeoutException('x')), AppErrorText.timeout);
  });

  test('server answers map by status, ignoring the server text', () {
    String forStatus(int status) => appErrorMessage(
      _dio(
        DioExceptionType.badResponse,
        status: status,
        data: {'message': 'pg: relation "users" does not exist'},
      ),
    );
    expect(forStatus(500), AppErrorText.server);
    expect(forStatus(503), AppErrorText.server);
    expect(forStatus(429), AppErrorText.rateLimited);
    expect(forStatus(404), AppErrorText.notFound);
    expect(forStatus(403), AppErrorText.forbidden);
    expect(forStatus(401), AppErrorText.signedOut);
    expect(forStatus(422), AppErrorText.badInput);
  });

  test('nothing from the exception leaks into the message', () {
    for (final type in DioExceptionType.values) {
      final message = appErrorMessage(_dio(type, status: 500));
      expect(message, isNot(contains('10.0.2.2')));
      expect(message, isNot(contains('Exception')));
      expect(message, isNot(contains('http')));
    }
    expect(appErrorMessage(StateError('boom at line 3')), AppErrorText.generic);
    expect(appErrorMessage(null), AppErrorText.generic);
  });

  test('feature failures keep their vetted message', () {
    expect(
      appErrorMessage(const BookingFailure('That slot is full.')),
      'That slot is full.',
    );
  });
}
