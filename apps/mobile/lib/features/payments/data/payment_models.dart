/// What the payment endpoints send, read into plain Dart classes.
///
/// Parsing is strict about the fields the app needs and throws a
/// [FormatException] when one is missing or has the wrong type; the repository
/// turns that into "the server sent an answer the app could not read".
library;

import 'dart:typed_data';

int _wholeNumber(Object? value, String name) {
  if (value is int) return value;
  if (value is num && value == value.roundToDouble()) return value.toInt();
  throw FormatException('Expected a whole number for "$name"');
}

String _text(Object? value, String name) {
  if (value is String) return value;
  throw FormatException('Expected text for "$name"');
}

Map<String, dynamic> _map(Object? value) {
  if (value is Map<String, dynamic>) return value;
  if (value is Map) return Map<String, dynamic>.from(value);
  throw const FormatException('Expected an object');
}

/// One way to pay a booking, with its convenience fee worked out by the server
/// for this booking. The app never calculates a fee: what is shown here is
/// what is charged and printed on the e-Receipt.
class CheckoutChannel {
  const CheckoutChannel({
    required this.code,
    required this.name,
    required this.convenienceFeeCentavos,
    required this.totalCentavos,
  });

  factory CheckoutChannel.fromJson(Map<String, dynamic> json) {
    return CheckoutChannel(
      code: _text(json['code'], 'code'),
      name: _text(json['name'], 'name'),
      convenienceFeeCentavos: _wholeNumber(
        json['convenienceFeeCentavos'],
        'convenienceFeeCentavos',
      ),
      totalCentavos: _wholeNumber(json['totalCentavos'], 'totalCentavos'),
    );
  }

  final String code;
  final String name;
  final int convenienceFeeCentavos;

  /// Service fees plus this channel's convenience fee.
  final int totalCentavos;

  bool get hasFee => convenienceFeeCentavos > 0;
}

/// What the client sees before paying: the Service fees, then each channel.
class CheckoutChannels {
  const CheckoutChannels({
    required this.bookingId,
    required this.subtotalCentavos,
    required this.channels,
  });

  factory CheckoutChannels.fromJson(Map<String, dynamic> json) {
    final rawChannels = json['channels'];
    if (rawChannels is! List) {
      throw const FormatException('Expected a list for "channels"');
    }
    return CheckoutChannels(
      bookingId: _wholeNumber(json['bookingId'], 'bookingId'),
      subtotalCentavos: _wholeNumber(
        json['subtotalCentavos'],
        'subtotalCentavos',
      ),
      channels: [
        for (final channel in rawChannels)
          CheckoutChannel.fromJson(_map(channel)),
      ],
    );
  }

  final int bookingId;
  final int subtotalCentavos;
  final List<CheckoutChannel> channels;
}

/// A started payment: where the provider's hosted checkout page is.
class PaymentCheckout {
  const PaymentCheckout({
    required this.paymentId,
    required this.status,
    required this.amountCentavos,
    required this.convenienceFeeCentavos,
    required this.checkoutUrl,
  });

  factory PaymentCheckout.fromJson(Map<String, dynamic> json) {
    final url = _text(json['checkoutUrl'], 'checkoutUrl');
    final parsed = Uri.tryParse(url);
    if (parsed == null || !parsed.hasScheme) {
      throw const FormatException('Expected a web address for "checkoutUrl"');
    }
    return PaymentCheckout(
      paymentId: _wholeNumber(json['paymentId'], 'paymentId'),
      status: _text(json['status'], 'status'),
      amountCentavos: _wholeNumber(json['amountCentavos'], 'amountCentavos'),
      convenienceFeeCentavos: _wholeNumber(
        json['convenienceFeeCentavos'],
        'convenienceFeeCentavos',
      ),
      checkoutUrl: parsed,
    );
  }

  final int paymentId;
  final String status;
  final int amountCentavos;
  final int convenienceFeeCentavos;
  final Uri checkoutUrl;
}

/// The server's word on a payment's progress.
///
/// Only [succeeded] means paid. A payment the server has not settled yet is
/// [waiting]. The app never decides this itself: arriving back from the
/// provider's page proves nothing about the payment.
enum PaymentOutcome {
  /// The provider has not confirmed yet (`initiated` or `pending`).
  waiting,

  /// Confirmed by the provider's signed notification: the booking is paid.
  succeeded,

  /// The payment did not go through (`failed` or `expired`).
  notCompleted,

  /// The money was returned (`refunded`).
  refunded,

  /// A status this version of the app does not know. Treated as not paid.
  unknown,
}

/// A payment as the server reports it right now.
class PaymentStatus {
  const PaymentStatus({
    required this.paymentId,
    required this.bookingId,
    required this.referenceNumber,
    required this.status,
    required this.bookingStatus,
    required this.amountCentavos,
    required this.receiptNumber,
  });

  factory PaymentStatus.fromJson(Map<String, dynamic> json) {
    final receipt = json['receiptNumber'];
    return PaymentStatus(
      paymentId: _wholeNumber(json['paymentId'], 'paymentId'),
      bookingId: _wholeNumber(json['bookingId'], 'bookingId'),
      referenceNumber: _text(json['referenceNumber'], 'referenceNumber'),
      status: _text(json['status'], 'status'),
      bookingStatus: _text(json['bookingStatus'], 'bookingStatus'),
      amountCentavos: _wholeNumber(json['amountCentavos'], 'amountCentavos'),
      receiptNumber: receipt is String && receipt.isNotEmpty ? receipt : null,
    );
  }

  final int paymentId;
  final int bookingId;
  final String referenceNumber;

  /// The payment's own status, e.g. `pending`, `succeeded`.
  final String status;

  /// The booking's status, e.g. `pending_payment`, `paid`.
  final String bookingStatus;
  final int amountCentavos;

  /// Set once the payment succeeded and its e-Receipt exists.
  final String? receiptNumber;

  PaymentOutcome get outcome {
    switch (status) {
      case 'initiated':
      case 'pending':
        return PaymentOutcome.waiting;
      case 'succeeded':
        return PaymentOutcome.succeeded;
      case 'failed':
      case 'expired':
        return PaymentOutcome.notCompleted;
      case 'refunded':
        return PaymentOutcome.refunded;
      default:
        return PaymentOutcome.unknown;
    }
  }

  /// Paid, and only because the server says so.
  bool get isPaid => outcome == PaymentOutcome.succeeded;

  /// Whether the booking can still be paid, so "pay again" makes sense.
  bool get canPayAgain => bookingStatus == 'pending_payment';
}

/// The e-Receipt PDF, ready to show or save.
class ReceiptFile {
  const ReceiptFile({required this.fileName, required this.bytes});

  final String fileName;
  final Uint8List bytes;
}
