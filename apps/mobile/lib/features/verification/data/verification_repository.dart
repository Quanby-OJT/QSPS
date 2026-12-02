import 'package:dio/dio.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/features/bookings/data/booking_failures.dart';
import 'package:mobile/features/history/data/history_failures.dart';
import 'package:mobile/features/verification/data/verification_failures.dart';
import 'package:mobile/features/verification/data/verification_models.dart';

/// The public check of a document's QR code. No sign-in is needed, and the
/// server limits how often it can be asked.
///
/// Every method throws a [BookingFailure] and nothing else.
class VerificationRepository {
  VerificationRepository(this._dio);

  final Dio _dio;

  /// A document of this system, by the token in its QR code.
  Future<DocumentVerification> byToken(String token) {
    return _get(ApiConstants.documentVerification(token));
  }

  /// A document of the old system, by what its QR code holds.
  Future<DocumentVerification> byOtherContent(String content) {
    return _get(
      ApiConstants.legacyDocumentVerification,
      query: {'content': content},
    );
  }

  /// A document by the number printed on it and the 8-character code beside
  /// it, for when the QR code cannot be scanned.
  Future<DocumentVerification> byNumberAndCode({
    required String documentNumber,
    required String code,
  }) {
    return _get(
      ApiConstants.documentVerificationByNumber,
      query: {'documentNumber': documentNumber, 'code': code},
    );
  }

  /// An e-Receipt, by the token in its QR code.
  Future<ReceiptVerification> receiptByToken(String token) {
    return _fetch(
      ApiConstants.receiptVerification(token),
      ReceiptVerification.fromJson,
    );
  }

  Future<DocumentVerification> _get(String url, {Map<String, String>? query}) {
    return _fetch(url, DocumentVerification.fromJson, query: query);
  }

  Future<T> _fetch<T>(
    String url,
    T Function(Object? body) read, {
    Map<String, String>? query,
  }) async {
    try {
      final response = await _dio.get<Object?>(url, queryParameters: query);
      try {
        return read(response.data);
      } on FormatException {
        throw const BookingFailure(kUnexpectedAnswerMessage);
      }
    } on DioException catch (error) {
      final status = error.response?.statusCode;
      if (status == 404) throw const VerificationNotFound();
      if (status == 429) throw const VerificationRateLimited();
      if (status == 400) {
        throw VerificationInvalidInput(
          bookingFailureFromBody(status, error.response?.data).message,
        );
      }
      throw historyFailureFrom(error);
    }
  }
}
