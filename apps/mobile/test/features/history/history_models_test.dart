import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/history/data/history_labels.dart';
import 'package:mobile/features/history/data/history_models.dart';

import 'samples.dart';

void main() {
  group('BookingSummary', () {
    test('reads a list row', () {
      final summary = BookingSummary.fromJson(summaryJson());

      expect(summary.id, 98);
      expect(summary.referenceNumber, 'QSPS-261202-R98T4S');
      expect(summary.status, 'paid');
      expect(summary.clientStatus, 'Paid');
      expect(summary.totalCentavos, 51500);
      expect(summary.isLegacy, isFalse);
      expect(summary.holdExpiresAt, isNull);
      expect(summary.items.single.serviceName, 'Physical Examination');
    });

    test('knows a booking imported from the old system', () {
      final summary = BookingSummary.fromJson({
        ...summaryJson(reference: 'BOQ-2019-000123'),
        'source': 'legacy',
      });
      expect(summary.isLegacy, isTrue);
      expect(summary.referenceNumber, 'BOQ-2019-000123');
    });

    test('refuses an answer without a reference number', () {
      final json = summaryJson()..remove('referenceNumber');
      expect(() => BookingSummary.fromJson(json), throwsFormatException);
    });

    test('refuses an answer without the status the client sees', () {
      final json = summaryJson()..remove('clientStatus');
      expect(() => BookingSummary.fromJson(json), throwsFormatException);
    });
  });

  group('BookingDetail', () {
    test('reads the payment, the e-Receipt and the documents', () {
      final detail = BookingDetail.fromJson(detailJson());

      expect(detail.summary.referenceNumber, 'QSPS-261202-R98T4S');
      expect(detail.payment?.channelName, 'GCash');
      expect(detail.payment?.convenienceFeeCentavos, 1500);
      expect(detail.receipt?.paymentId, 33);
      expect(detail.receipt?.receiptNumber, 'QSPS-R-261202-000033');
      expect(detail.documents.single.documentNumber, 'PEC-MNL-000012');
      expect(detail.documents.single.validUntil, isNull);
    });

    test('an unpaid booking has no payment, receipt or documents', () {
      final detail = BookingDetail.fromJson({
        ...summaryJson(status: 'pending_payment', clientStatus: 'Pending'),
        'payment': null,
        'receipt': null,
        'documents': <Object?>[],
      });

      expect(detail.payment, isNull);
      expect(detail.receipt, isNull);
      expect(detail.documents, isEmpty);
    });
  });

  group('lists', () {
    test('reads the bookings list', () {
      final bookings = readMyBookings({
        'bookings': [
          summaryJson(),
          summaryJson(id: 99, reference: 'QSPS-261201-ABCDEF'),
        ],
      });
      expect(bookings.map((b) => b.id), [98, 99]);
    });

    test('an empty history is an empty list, not an error', () {
      expect(readMyBookings({'bookings': <Object?>[]}), isEmpty);
      expect(readMyDocuments({'documents': <Object?>[]}), isEmpty);
    });

    test('reads the documents list', () {
      final documents = readMyDocuments({
        'documents': [documentJson()],
      });
      expect(documents.single.documentNumber, 'PEC-MNL-000012');
      expect(documents.single.isValid, isTrue);
      expect(documents.single.validUntil, '2027-12-03');
    });

    test('refuses an answer that is not a list of bookings', () {
      expect(() => readMyBookings({'bookings': 'none'}), throwsFormatException);
      expect(() => readMyBookings('nothing'), throwsFormatException);
    });
  });

  group('labels', () {
    test('say what each status means', () {
      expect(bookingStatusLabel('pending_payment'), 'Waiting for payment');
      expect(bookingStatusLabel('refund_requested'), 'Refund requested');
      expect(itemStatusLabel('in_assessment'), 'In assessment');
      expect(documentStatusLabel('superseded'), 'Replaced by a newer document');
      expect(paymentStatusLabel('succeeded'), 'Paid');
    });

    test('name every document type', () {
      expect(documentTypeLabel('icv-record'), 'Vaccination record (ICV)');
      expect(documentTypeLabel('haccp'), 'HACCP certificate');
    });

    test('a code the app does not know still reads as words', () {
      expect(bookingStatusLabel('on_hold'), 'On hold');
      expect(documentTypeLabel('new-kind'), 'New kind');
    });
  });
}
