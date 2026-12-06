import 'dart:io';

import 'package:dio/dio.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/features/bookings/data/booking_cart.dart';
import 'package:mobile/features/bookings/data/booking_endpoints.dart';
import 'package:mobile/features/bookings/data/booking_failures.dart';
import 'package:mobile/features/bookings/data/booking_models.dart';
import 'package:mobile/features/bookings/data/idempotency_key.dart';

/// The booking endpoints: what can be booked, the questionnaire and policies
/// for a Service, creating a Booking, and moving one of its items.
///
/// Every method throws a [BookingFailure] (never a raw Dio error), whose
/// message is the server's own wording.
class BookingsRepository {
  BookingsRepository(this._dio);

  final Dio _dio;

  /// The Services open for booking.
  Future<List<BookableService>> availableServices() async {
    final body = await _get(ApiConstants.servicesAvailable);
    return _read(
      () => [
        for (final item in asJsonList(body))
          BookableService.fromJson(asJsonMap(item)),
      ],
    );
  }

  /// The locations open for booking.
  Future<List<BookableLocation>> availableLocations() async {
    final body = await _get(ApiConstants.locationsAvailable);
    return _read(
      () => [
        for (final item in asJsonList(body))
          BookableLocation.fromJson(asJsonMap(item)),
      ],
    );
  }

  /// Each slot of one Service at one location in a Manila month ("YYYY-MM").
  Future<List<SlotAvailability>> slotAvailability({
    required int serviceId,
    required int locationId,
    required String month,
  }) async {
    final body = await _get(
      ApiConstants.scheduleAvailability,
      query: {'serviceId': serviceId, 'locationId': locationId, 'month': month},
    );
    return _read(
      () => [
        for (final item in asJsonList(body))
          SlotAvailability.fromJson(asJsonMap(item)),
      ],
    );
  }

  /// The written policies the client reads, and may have to accept, to book
  /// this Service.
  Future<List<PolicySummary>> bookingPolicies(int serviceId) async {
    final body = await _get(
      ApiConstants.bookingPolicies,
      query: {'serviceId': serviceId},
    );
    return _read(
      () => [
        for (final item in asJsonList(body))
          PolicySummary.fromJson(asJsonMap(item)),
      ],
    );
  }

  /// The questionnaire for a Service, or null when it has none.
  Future<BookingForm?> bookingForm(int serviceId) async {
    final body = await _get(
      ApiConstants.bookingForm,
      query: {'serviceId': serviceId},
    );
    if (_isEmpty(body)) return null;
    return _read(() => BookingForm.fromJson(asJsonMap(body)));
  }

  /// The client's one booking awaiting payment, or null.
  Future<Booking?> unpaidBooking() async {
    final body = await _get(ApiConstants.unpaidBooking);
    if (_isEmpty(body)) return null;
    return _read(() => Booking.fromJson(asJsonMap(body)));
  }

  /// Books every item together: one Booking, all places held or none.
  ///
  /// [idempotencyKey] makes a retry safe. If the answer was lost on the way
  /// back, sending the same key again returns the first Booking instead of
  /// making a second one.
  Future<Booking> createBooking({
    required List<CheckoutItem> items,
    required List<int> acceptedPolicyDocumentIds,
    required String idempotencyKey,
  }) async {
    final body = await _post(
      ApiConstants.bookings,
      data: {
        'items': [for (final item in items) item.toJson()],
        'acceptedPolicyDocumentIds': acceptedPolicyDocumentIds,
      },
      idempotencyKey: idempotencyKey,
    );
    return _read(() => Booking.fromJson(asJsonMap(body)));
  }

  /// Stores a file answer. The answer then holds the returned `fileKey`.
  ///
  /// The server accepts a PDF, JPG or PNG up to 5 MB and checks the content
  /// again.
  Future<FormUpload> uploadFormFile({
    required String path,
    required String fileName,
    required String contentType,
  }) async {
    try {
      final form = FormData.fromMap({
        'file': await MultipartFile.fromFile(
          path,
          filename: fileName,
          contentType: DioMediaType.parse(contentType),
        ),
      });
      final response = await _dio.post<Object?>(
        ApiConstants.bookingFormUploads,
        data: form,
        options: Options(contentType: Headers.multipartFormDataContentType),
      );
      final upload = _read(() => FormUpload.fromJson(asJsonMap(response.data)));
      return upload;
    } on DioException catch (error) {
      throw bookingFailureFrom(error);
    } on FileSystemException {
      throw const BookingFailure(
        'The file could not be read. Choose it again.',
      );
    }
  }

  /// Moves one item to another slot for the same Service and location.
  Future<Booking> rescheduleItem({
    required int bookingId,
    required int bookingItemId,
    required int scheduleSlotId,
    required String idempotencyKey,
  }) async {
    final body = await _post(
      ApiConstants.rescheduleBookingItem(bookingId, bookingItemId),
      data: {'scheduleSlotId': scheduleSlotId},
      idempotencyKey: idempotencyKey,
    );
    return _read(() => Booking.fromJson(asJsonMap(body)));
  }

  /// Cancels the client's own booking that is still waiting for payment. The
  /// server releases its slot places and answers with the cancelled Booking.
  ///
  /// Refused (409) once the booking is paid, already cancelled, or while a
  /// payment for it is still being processed.
  Future<Booking> cancelBooking(int bookingId) async {
    final body = await _post(
      BookingEndpoints.cancel(bookingId),
      data: const <String, Object?>{},
      idempotencyKey: newIdempotencyKey(),
    );
    return _read(() => Booking.fromJson(asJsonMap(body)));
  }

  /// RON-299: cancels the client's own paid booking and requests a refund of
  /// its service fees, in one step. Answers with the refund request's id.
  ///
  /// Refused (409) when a service was checked in, the appointment is closer
  /// than the notice the policy sets, or a refund is already in progress.
  Future<int> cancelAndRequestRefund(int bookingId, {String? reason}) async {
    final trimmed = reason?.trim() ?? '';
    final body = await _post(
      BookingEndpoints.cancelAndRefund(bookingId),
      data: <String, Object?>{if (trimmed.isNotEmpty) 'reason': trimmed},
      idempotencyKey: newIdempotencyKey(),
    );
    return _read(() {
      final id = asJsonMap(body)['id'];
      if (id is int) return id;
      throw const FormatException('Expected the refund request id');
    });
  }

  /// Marks the client's unpaid booking as paid at the BOQ cashier instead of
  /// online. Answers with the updated Booking.
  Future<Booking> payOnsite(int bookingId) async {
    final body = await _post(
      BookingEndpoints.payOnsite(bookingId),
      data: const <String, Object?>{},
      idempotencyKey: newIdempotencyKey(),
    );
    return _read(() => Booking.fromJson(asJsonMap(body)));
  }

  Future<Object?> _get(String url, {Map<String, Object?>? query}) async {
    try {
      final response = await _dio.get<Object?>(url, queryParameters: query);
      return response.data;
    } on DioException catch (error) {
      throw bookingFailureFrom(error);
    }
  }

  Future<Object?> _post(
    String url, {
    required Object data,
    required String idempotencyKey,
  }) async {
    try {
      final response = await _dio.post<Object?>(
        url,
        data: data,
        options: Options(headers: {'Idempotency-Key': idempotencyKey}),
      );
      return response.data;
    } on DioException catch (error) {
      throw bookingFailureFrom(error);
    }
  }

  /// Reads an answer, turning a malformed one into a [BookingFailure].
  T _read<T>(T Function() parse) {
    try {
      return parse();
    } on FormatException {
      throw const BookingFailure(kUnexpectedAnswerMessage);
    } on TypeError {
      throw const BookingFailure(kUnexpectedAnswerMessage);
    }
  }

  bool _isEmpty(Object? body) =>
      body == null || (body is String && body.isEmpty);
}
