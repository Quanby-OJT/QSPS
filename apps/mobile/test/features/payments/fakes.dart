import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:mobile/features/payments/data/payment_models.dart';
import 'package:mobile/features/payments/data/payments_repository.dart';

/// A payments repository the tests control.
class FakePaymentsRepository extends PaymentsRepository {
  FakePaymentsRepository() : super(Dio());

  Future<CheckoutChannels> Function(int bookingId)? onChannels;
  Future<PaymentCheckout> Function()? onCreate;
  Future<PaymentStatus> Function(int paymentId)? onStatus;
  Future<ReceiptFile> Function(int paymentId, String receiptNumber)? onReceipt;

  final List<Map<String, Object?>> created = [];
  int statusChecks = 0;
  int receiptFetches = 0;

  @override
  Future<CheckoutChannels> checkoutChannels(int bookingId) =>
      onChannels!(bookingId);

  @override
  Future<PaymentCheckout> createPayment({
    required int bookingId,
    required String channelCode,
    required String idempotencyKey,
  }) {
    created.add({
      'bookingId': bookingId,
      'channelCode': channelCode,
      'key': idempotencyKey,
    });
    return onCreate!();
  }

  @override
  Future<PaymentStatus> paymentStatus(int paymentId) {
    statusChecks++;
    return onStatus!(paymentId);
  }

  @override
  Future<ReceiptFile> receipt({
    required int paymentId,
    required String receiptNumber,
  }) {
    receiptFetches++;
    return onReceipt!(paymentId, receiptNumber);
  }
}

CheckoutChannels channelsOf({
  int subtotal = 50000,
  List<CheckoutChannel>? channels,
}) => CheckoutChannels(
  bookingId: 41,
  subtotalCentavos: subtotal,
  channels:
      channels ??
      const [
        CheckoutChannel(
          code: 'gcash',
          name: 'GCash',
          convenienceFeeCentavos: 1500,
          totalCentavos: 51500,
        ),
        CheckoutChannel(
          code: 'card',
          name: 'Visa / Mastercard',
          convenienceFeeCentavos: 0,
          totalCentavos: 50000,
        ),
      ],
);

PaymentCheckout checkoutOf({int paymentId = 7}) => PaymentCheckout(
  paymentId: paymentId,
  status: 'pending',
  amountCentavos: 51500,
  convenienceFeeCentavos: 1500,
  checkoutUrl: Uri.parse('https://pay.gateway.example/checkout/abc'),
);

PaymentStatus statusOf({
  String status = 'pending',
  String bookingStatus = 'pending_payment',
  String? receiptNumber,
}) => PaymentStatus(
  paymentId: 7,
  bookingId: 41,
  referenceNumber: 'QSPS-261202-7YLJFX',
  status: status,
  bookingStatus: bookingStatus,
  amountCentavos: 51500,
  receiptNumber: receiptNumber,
);

ReceiptFile receiptFileOf({String fileName = 'RCP-2026-0007.pdf'}) =>
    ReceiptFile(
      fileName: fileName,
      bytes: Uint8List.fromList('%PDF-1.4 test'.codeUnits),
    );
