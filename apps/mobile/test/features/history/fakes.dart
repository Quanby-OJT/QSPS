import 'package:dio/dio.dart';
import 'package:mobile/features/bookings/data/booking_failures.dart';
import 'package:mobile/features/history/data/history_repository.dart';
import 'package:mobile/features/payments/data/payment_models.dart';

/// A repository the tests control. A handler left unset fails the test loudly
/// when called.
class FakeHistoryRepository extends HistoryRepository {
  FakeHistoryRepository() : super(Dio());

  Future<Object?> Function()? onBookings;
  Future<Object?> Function(int bookingId)? onDetail;
  Future<Object?> Function()? onDocuments;
  Future<ReceiptFile> Function(int documentId, String documentNumber)?
  onDocumentPdf;

  int bookingsFetches = 0;
  int detailFetches = 0;
  int documentsFetches = 0;
  int pdfFetches = 0;

  @override
  Future<Object?> myBookings() {
    bookingsFetches++;
    return onBookings!();
  }

  @override
  Future<Object?> bookingDetail(int bookingId) {
    detailFetches++;
    return onDetail!(bookingId);
  }

  @override
  Future<Object?> myDocuments() {
    documentsFetches++;
    return onDocuments!();
  }

  @override
  Future<ReceiptFile> documentPdf({
    required int documentId,
    required String documentNumber,
  }) {
    pdfFetches++;
    return onDocumentPdf!(documentId, documentNumber);
  }
}

/// A server failure with the given status.
BookingFailure refusal(String message, int status) =>
    BookingFailure(message, status: status);
