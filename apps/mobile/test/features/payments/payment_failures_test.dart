import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/bookings/data/booking_failures.dart';
import 'package:mobile/features/payments/data/payment_failures.dart';

DioException refused(int status, Object? body) {
  final options = RequestOptions(path: '/payments');
  return DioException.badResponse(
    statusCode: status,
    requestOptions: options,
    response: Response<Object?>(
      requestOptions: options,
      statusCode: status,
      data: body,
    ),
  );
}

void main() {
  test("keeps the server's own wording and status", () {
    final failure = paymentFailureFrom(
      refused(409, {'message': 'This booking is not awaiting payment'}),
    );
    expect(failure.message, 'This booking is not awaiting payment');
    expect(failure.status, 409);
  });

  test('says nobody is charged twice when the connection is lost', () {
    final failure = paymentFailureFrom(
      DioException.connectionError(
        requestOptions: RequestOptions(path: '/payments'),
        reason: 'offline',
      ),
    );
    expect(failure, isA<PaymentNetworkFailure>());
    expect(failure.message, contains('not be charged twice'));
  });

  test('explains a signed-out session', () {
    final failure = paymentFailureFrom(refused(401, null));
    expect(
      failure.message,
      'Your session has ended. Sign in again to continue.',
    );
  });

  test('passes an existing failure through unchanged', () {
    const original = BookingFailure('Nope', status: 400);
    expect(identical(paymentFailureFrom(original), original), isTrue);
  });

  test('turns anything else into a plain retry message', () {
    final failure = paymentFailureFrom(StateError('boom'));
    expect(failure.message, 'Something went wrong. Please try again.');
  });
}
