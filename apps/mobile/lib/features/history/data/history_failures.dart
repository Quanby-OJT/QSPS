import 'package:dio/dio.dart';
import 'package:mobile/features/bookings/data/booking_failures.dart';

/// No answer came back while reading bookings or documents: the phone is
/// offline, the connection dropped, or the request timed out. This is the
/// failure that makes the app fall back to what it saved earlier.
class HistoryNetworkFailure extends BookingFailure {
  const HistoryNetworkFailure()
    : super('There is no connection. Check your internet and try again.');
}

/// Turns whatever a read threw into a [BookingFailure] whose message the screen
/// can show as it is.
BookingFailure historyFailureFrom(Object error) {
  if (error is BookingFailure) return error;
  if (error is DioException) {
    final response = error.response;
    if (response == null) return const HistoryNetworkFailure();
    return bookingFailureFromBody(response.statusCode, response.data);
  }
  return const BookingFailure('Something went wrong. Please try again.');
}

/// Whether the server could not be reached, so that what the app saved earlier
/// is the best answer there is.
///
/// A refusal such as "not found" or "not allowed" is not this: the server did
/// answer, and showing an old copy would contradict it.
bool serverUnreachable(BookingFailure failure) {
  if (failure is HistoryNetworkFailure) return true;
  final status = failure.status;
  return status != null && status >= 500;
}
