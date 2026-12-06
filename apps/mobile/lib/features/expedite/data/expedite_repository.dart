import 'dart:io';

import 'package:dio/dio.dart';
import 'package:mobile/features/bookings/data/booking_failures.dart';
import 'package:mobile/features/bookings/data/booking_models.dart';
import 'package:mobile/features/expedite/data/expedite_endpoints.dart';
import 'package:mobile/features/expedite/data/expedite_models.dart';

/// The client's expedite endpoints: is it open, the questionnaire and
/// policies for a Service, uploading a travel document, sending a request and
/// listing past ones.
///
/// Every method throws a [BookingFailure] (never a raw Dio error), whose
/// message is the server's own wording.
class ExpediteRepository {
  ExpediteRepository(this._dio);

  final Dio _dio;

  /// Whether expedite requests are open now (Policy
  /// `booking.expedite_enabled`).
  Future<bool> isEnabled() async {
    final body = await _get(ExpediteEndpoints.settings);
    return _read(() => asJsonMap(body)['enabled'] == true);
  }

  /// The caller's own requests, newest first.
  Future<List<ExpediteRequest>> myRequests() async {
    final body = await _get(ExpediteEndpoints.requests);
    return _read(
      () => [
        for (final item in asJsonList(body))
          ExpediteRequest.fromJson(asJsonMap(item)),
      ],
    );
  }

  /// The questionnaire to answer for this Service, or null when it has none.
  Future<BookingForm?> form(int serviceId) async {
    final body = await _get(
      ExpediteEndpoints.form,
      query: {'serviceId': serviceId},
    );
    if (body == null || (body is String && body.isEmpty)) return null;
    return _read(() => BookingForm.fromJson(asJsonMap(body)));
  }

  /// The written policies to read, and maybe accept, for this Service.
  Future<List<PolicySummary>> policies(int serviceId) async {
    final body = await _get(
      ExpediteEndpoints.policies,
      query: {'serviceId': serviceId},
    );
    return _read(
      () => [
        for (final item in asJsonList(body))
          PolicySummary.fromJson(asJsonMap(item)),
      ],
    );
  }

  /// Stores the travel document (a PDF, JPG or PNG up to 5 MB) in the
  /// caller's own upload folder. The request then refers to its `fileKey`.
  Future<FormUpload> uploadTravelDocument({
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
        ExpediteEndpoints.uploads,
        data: form,
        options: Options(contentType: Headers.multipartFormDataContentType),
      );
      return _read(() => FormUpload.fromJson(asJsonMap(response.data)));
    } on DioException catch (error) {
      throw bookingFailureFrom(error);
    } on FileSystemException {
      throw const BookingFailure(
        'The file could not be read. Choose it again.',
      );
    }
  }

  /// Sends a new request. [idempotencyKey] makes a retry after a lost answer
  /// return the first request instead of a second one.
  Future<ExpediteRequest> submit(
    ExpediteDraft draft, {
    required String idempotencyKey,
  }) async {
    try {
      final response = await _dio.post<Object?>(
        ExpediteEndpoints.requests,
        data: draft.toJson(),
        options: Options(headers: {'Idempotency-Key': idempotencyKey}),
      );
      return _read(() => ExpediteRequest.fromJson(asJsonMap(response.data)));
    } on DioException catch (error) {
      throw bookingFailureFrom(error);
    }
  }

  Future<Object?> _get(String url, {Map<String, Object?>? query}) async {
    try {
      final response = await _dio.get<Object?>(url, queryParameters: query);
      return response.data;
    } on DioException catch (error) {
      throw bookingFailureFrom(error);
    }
  }

  T _read<T>(T Function() parse) {
    try {
      return parse();
    } on FormatException {
      throw const BookingFailure(kUnexpectedAnswerMessage);
    } on TypeError {
      throw const BookingFailure(kUnexpectedAnswerMessage);
    }
  }
}
