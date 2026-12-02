import 'package:dio/dio.dart';
import 'package:mobile/features/bookings/data/booking_failures.dart';

/// No answer came back while paying: the phone is offline, the connection
/// dropped, or the request timed out. The payment MAY have been started, so
/// the screen keeps the same idempotency key for the retry.
class PaymentNetworkFailure extends BookingFailure {
  const PaymentNetworkFailure()
    : super(
        'The connection was lost. Check your internet and try again. '
        'You will not be charged twice.',
      );
}

/// Turns whatever a payment request threw into a [BookingFailure] whose
/// message the screen can show as it is.
///
/// The server's own wording is kept (it says, for example, that the booking is
/// no longer awaiting payment). The same failure type as the booking calls is
/// used on purpose: both read the same `{message, data}` refusal.
BookingFailure paymentFailureFrom(Object error) {
  if (error is BookingFailure) return error;
  if (error is DioException) {
    final response = error.response;
    if (response == null) return const PaymentNetworkFailure();
    return bookingFailureFromBody(response.statusCode, response.data);
  }
  return const BookingFailure('Something went wrong. Please try again.');
}
