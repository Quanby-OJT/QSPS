import 'package:mobile/core/constants/api_constants.dart';

/// Booking endpoints added after the shared list in `ApiConstants`.
///
/// Kept beside the feature so that the shared constants file stays small.
class BookingEndpoints {
  BookingEndpoints._();

  /// `POST /bookings/{bookingId}/cancel`: the client cancels their own
  /// booking that is still waiting for payment. The server releases its
  /// slot places in the same step.
  static String cancel(int bookingId) =>
      '${ApiConstants.versionedUrl}/bookings/$bookingId/cancel';

  /// `POST /bookings/{bookingId}/cancel-and-refund` (RON-299): the client
  /// cancels their own paid booking and asks for its service fees back. The
  /// server releases the slot places and files the refund request together.
  static String cancelAndRefund(int bookingId) =>
      '${ApiConstants.versionedUrl}/bookings/$bookingId/cancel-and-refund';

  /// `POST /bookings/{bookingId}/pay-onsite`: the client chooses to pay at
  /// the BOQ cashier. The online payment hold no longer applies; an unpaid
  /// booking is cancelled at the arrival cutoff instead.
  static String payOnsite(int bookingId) =>
      '${ApiConstants.versionedUrl}/bookings/$bookingId/pay-onsite';
}
