import 'package:dio/dio.dart';

/// Why a booking request failed, in words the screen can show as they are.
///
/// The server's own message is kept untouched: it names the Service and says
/// what to do, and it is the same text the web shows.
class BookingFailure implements Exception {
  const BookingFailure(this.message, {this.status});

  final String message;

  /// The HTTP status, or null when no answer came back.
  final int? status;

  @override
  String toString() => message;
}

/// No answer came back: the phone is offline, the connection dropped, or the
/// request timed out. The booking MAY have been made, so the screen keeps the
/// same idempotency key for the retry.
class BookingNetworkFailure extends BookingFailure {
  const BookingNetworkFailure()
    : super(
        'The connection was lost. Check your internet and try again. '
        'You will not be booked twice.',
      );
}

/// The server refused one slot: full, closed, already started, or its Service
/// or Location no longer takes bookings. [scheduleSlotId] says which one.
class BookingSlotFailure extends BookingFailure {
  const BookingSlotFailure(
    super.message, {
    super.status,
    required this.scheduleSlotId,
  });

  final int scheduleSlotId;
}

/// The server refused one Service's answers: some questions need fixing
/// ([fieldErrors], question id to message), or the questionnaire changed while
/// the client was booking ([formChanged]).
class BookingFormFailure extends BookingFailure {
  const BookingFormFailure(
    super.message, {
    super.status,
    this.serviceId,
    this.scheduleSlotId,
    this.fieldErrors = const <String, String>{},
    this.formChanged = false,
  });

  final int? serviceId;
  final int? scheduleSlotId;
  final Map<String, String> fieldErrors;
  final bool formChanged;
}

/// RON-250 (R232): the client already holds an active booking, so the
/// checkout was refused. The API's typed error `ACTIVE_BOOKING_EXISTS` (409)
/// names it: unpaid ([reason] `unpaid`), or paid with an appointment still
/// to come (`upcoming`). Nothing was booked.
class BookingActiveFailure extends BookingFailure {
  const BookingActiveFailure(
    super.message, {
    super.status,
    required this.bookingId,
    required this.referenceNumber,
    required this.reason,
  });

  final int bookingId;
  final String referenceNumber;

  /// `unpaid` or `upcoming`.
  final String reason;

  bool get isUnpaid => reason == 'unpaid';

  /// A short heading for the refusal.
  String get title => isUnpaid
      ? 'You have a booking awaiting payment.'
      : 'You have an upcoming appointment.';
}

/// The typed error code of a refused checkout (contracts error map, RON-250).
const String kActiveBookingExistsCode = 'ACTIVE_BOOKING_EXISTS';

/// Text shown when the answer could not be read.
const String kUnexpectedAnswerMessage =
    'The server sent an answer the app could not read. Please try again.';

/// Turns whatever a request threw into a [BookingFailure].
BookingFailure bookingFailureFrom(Object error) {
  if (error is BookingFailure) return error;
  if (error is DioException) {
    final response = error.response;
    if (response == null) return const BookingNetworkFailure();
    return bookingFailureFromBody(response.statusCode, response.data);
  }
  return const BookingFailure('Something went wrong. Please try again.');
}

/// Reads the API's refusal: the oRPC error body is `{message, data}`, where
/// `data` may name the slot at fault, or carry the questionnaire's errors.
BookingFailure bookingFailureFromBody(int? status, Object? body) {
  String? message;
  Map<Object?, Object?>? data;
  Object? code;

  if (body is Map) {
    code = body['code'];
    final issues = body['data'] is Map ? (body['data'] as Map)['issues'] : null;
    final firstIssue = issues is List && issues.isNotEmpty
        ? issues.first
        : null;
    final issueMessage = firstIssue is Map ? firstIssue['message'] : null;
    final plainMessage = body['message'];
    final nested = body['error'] is Map
        ? (body['error'] as Map)['message']
        : null;
    for (final candidate in [issueMessage, plainMessage, nested]) {
      if (candidate is String && candidate.trim().isNotEmpty) {
        message = candidate;
        break;
      }
    }
    if (body['data'] is Map) data = body['data'] as Map;
  }

  message ??= _fallbackMessage(status);

  final fieldErrors = _stringMap(data?['fieldErrors']);
  final formChanged = data?['formChanged'] == true;
  final serviceId = _wholeNumber(data?['serviceId']);
  final slotId = _wholeNumber(data?['scheduleSlotId']);

  // RON-250: one active booking per client.
  final activeBookingId = _wholeNumber(data?['bookingId']);
  final activeReference = data?['referenceNumber'];
  if (code == kActiveBookingExistsCode &&
      activeBookingId != null &&
      activeReference is String) {
    return BookingActiveFailure(
      message,
      status: status,
      bookingId: activeBookingId,
      referenceNumber: activeReference,
      reason: data?['reason'] == 'upcoming' ? 'upcoming' : 'unpaid',
    );
  }

  // Questionnaire problems first: they carry the slot too, but the slot is not
  // what is wrong.
  if (fieldErrors != null || formChanged) {
    return BookingFormFailure(
      message,
      status: status,
      serviceId: serviceId,
      scheduleSlotId: slotId,
      fieldErrors: fieldErrors ?? const <String, String>{},
      formChanged: formChanged,
    );
  }
  if (slotId != null) {
    return BookingSlotFailure(message, status: status, scheduleSlotId: slotId);
  }
  return BookingFailure(message, status: status);
}

String _fallbackMessage(int? status) {
  switch (status) {
    case 401:
      return 'Your session has ended. Sign in again to continue.';
    case 403:
      return 'Your account is not allowed to do this.';
    case 429:
      return 'Too many requests. Wait a moment and try again.';
    default:
      return 'Request failed (${status ?? 'no status'}).';
  }
}

int? _wholeNumber(Object? value) {
  if (value is int) return value;
  if (value is num && value == value.roundToDouble()) return value.toInt();
  return null;
}

Map<String, String>? _stringMap(Object? value) {
  if (value is! Map) return null;
  final result = <String, String>{};
  value.forEach((key, entry) {
    if (key is String && entry is String) result[key] = entry;
  });
  return result;
}
