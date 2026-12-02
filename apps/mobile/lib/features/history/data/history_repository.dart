import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/features/bookings/data/booking_failures.dart';
import 'package:mobile/features/history/data/history_failures.dart';
import 'package:mobile/features/payments/data/payment_models.dart';
import 'package:mobile/shared/utils/pdf_bytes.dart';

/// The endpoints behind "My Transactions" and "My Documents".
///
/// The list and detail methods give back the server's answer as it came, so
/// the service can both read it and keep a copy. Every method throws a
/// [BookingFailure] (never a raw Dio error), whose message is the server's own
/// wording.
class HistoryRepository {
  HistoryRepository(this._dio);

  final Dio _dio;

  /// The client's bookings, newest first.
  Future<Object?> myBookings() => _get(ApiConstants.bookings);

  /// One of the client's bookings with its payment, receipt and documents.
  Future<Object?> bookingDetail(int bookingId) =>
      _get(ApiConstants.bookingDetails(bookingId));

  /// The client's documents, newest first.
  Future<Object?> myDocuments() => _get(ApiConstants.myDocuments);

  /// A document's PDF. Only its owner can fetch it.
  ///
  /// [documentNumber] names the file the client saves.
  Future<ReceiptFile> documentPdf({
    required int documentId,
    required String documentNumber,
  }) async {
    try {
      final response = await _dio.get<List<int>>(
        ApiConstants.documentPdf(documentId),
        options: Options(
          responseType: ResponseType.bytes,
          headers: {'Accept': 'application/pdf'},
        ),
      );
      final data = response.data;
      if (data == null || !looksLikePdf(data)) {
        throw const BookingFailure(kUnexpectedAnswerMessage);
      }
      return ReceiptFile(
        fileName: '${safeFileName(documentNumber)}.pdf',
        bytes: Uint8List.fromList(data),
      );
    } on DioException catch (error) {
      throw pdfFailureFrom(
        error,
        noAnswer: () => const HistoryNetworkFailure(),
        notFoundMessage: 'This document is not available.',
      );
    }
  }

  Future<Object?> _get(String url) async {
    try {
      final response = await _dio.get<Object?>(url);
      return response.data;
    } on DioException catch (error) {
      throw historyFailureFrom(error);
    }
  }
}
