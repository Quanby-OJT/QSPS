import 'package:mobile/features/bookings/data/booking_failures.dart';

/// The server does not know this code: it is not a document it issued.
class VerificationNotFound extends BookingFailure {
  const VerificationNotFound()
    : super(
        'We could not find a document for this code. Check that it is a '
        'Bureau of Quarantine document, then try again.',
        status: 404,
      );
}

/// Too many checks from this phone in a short time.
class VerificationRateLimited extends BookingFailure {
  const VerificationRateLimited()
    : super(
        'Too many checks in a short time. Wait a minute, then try again.',
        status: 429,
      );
}

/// The server refused what was typed (HTTP 400), for example a document
/// number that is not in the printed format. [message] says which field.
class VerificationInvalidInput extends BookingFailure {
  const VerificationInvalidInput(super.message) : super(status: 400);
}
