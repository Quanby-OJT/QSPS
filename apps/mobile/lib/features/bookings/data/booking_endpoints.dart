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
}
