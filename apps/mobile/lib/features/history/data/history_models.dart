/// What the booking history and document endpoints send, read into plain Dart
/// classes.
///
/// Parsing is strict about the fields the app needs and throws a
/// [FormatException] when one is missing or has the wrong type; the service
/// turns that into "the server sent an answer the app could not read".
library;

import 'package:mobile/features/bookings/data/booking_models.dart';

int _wholeNumber(Object? value, String name) {
  if (value is int) return value;
  if (value is num && value == value.roundToDouble()) return value.toInt();
  throw FormatException('Expected a whole number for "$name"');
}

String _text(Object? value, String name) {
  if (value is String) return value;
  throw FormatException('Expected text for "$name"');
}

String? _optionalText(Object? value) => value is String ? value : null;

DateTime _instant(Object? value, String name) {
  if (value is String) {
    final parsed = DateTime.tryParse(value);
    if (parsed != null) return parsed.toUtc();
  }
  throw FormatException('Expected a date and time for "$name"');
}

DateTime? _optionalInstant(Object? value, String name) =>
    value == null ? null : _instant(value, name);

/// One Booking in "My Transactions": the Reference Number, the Services with
/// their slots, the total, and the status the client sees.
class BookingSummary {
  const BookingSummary({
    required this.id,
    required this.referenceNumber,
    required this.status,
    required this.clientStatus,
    required this.isLegacy,
    required this.totalCentavos,
    required this.payOnsite,
    required this.holdExpiresAt,
    required this.createdAt,
    required this.items,
    this.clientRescheduleEnabled = true,
    this.refundStatus,
  });

  factory BookingSummary.fromJson(Map<String, dynamic> json) {
    return BookingSummary(
      id: _wholeNumber(json['id'], 'id'),
      referenceNumber: _text(json['referenceNumber'], 'referenceNumber'),
      status: _text(json['status'], 'status'),
      clientStatus: _text(json['clientStatus'], 'clientStatus'),
      isLegacy: json['source'] == 'legacy',
      totalCentavos: _wholeNumber(json['totalCentavos'], 'totalCentavos'),
      payOnsite: json['payOnsite'] == true,
      holdExpiresAt: _optionalInstant(json['holdExpiresAt'], 'holdExpiresAt'),
      createdAt: _instant(json['createdAt'], 'createdAt'),
      clientRescheduleEnabled: clientRescheduleEnabledFrom(json),
      refundStatus: _optionalText(json['refundStatus']),
      items: [
        for (final item in asJsonList(json['items']))
          BookingItem.fromJson(asJsonMap(item)),
      ],
    );
  }

  final int id;

  /// QSPS-YYMMDD-XXXXXX, or the original reference of an imported legacy
  /// booking. It is what the booking's QR code holds.
  final String referenceNumber;

  /// The exact status, e.g. `pending_payment`, `paid`, `completed`.
  final String status;

  /// What the client sees: `Pending`, `Paid` or `Cancelled`.
  final String clientStatus;

  /// History imported from the old system.
  final bool isLegacy;
  final int totalCentavos;
  final bool payOnsite;

  /// When an unpaid booking stops holding its places, or null.
  final DateTime? holdExpiresAt;
  final DateTime createdAt;
  final List<BookingItem> items;

  /// RON-291: false when `booking.client_reschedule_enabled` is off; the
  /// detail screen then offers no Reschedule. Defaults to true when absent.
  final bool clientRescheduleEnabled;

  /// RON-299: the latest refund request's status (`requested`, `approved`,
  /// `settled` or `rejected`), or null when there is none.
  final String? refundStatus;

  /// A refund was asked for and is not finished yet.
  bool get refundInProgress =>
      status == 'refund_requested' ||
      refundStatus == 'requested' ||
      refundStatus == 'approved';
}

/// RON-299: the latest refund request on the booking, as the client sees it.
class BookingRefundInfo {
  const BookingRefundInfo({
    required this.id,
    required this.status,
    required this.amountCentavos,
    required this.decisionNote,
    required this.filedByYou,
  });

  factory BookingRefundInfo.fromJson(Map<String, dynamic> json) {
    return BookingRefundInfo(
      id: _wholeNumber(json['id'], 'id'),
      status: _text(json['status'], 'status'),
      amountCentavos: _wholeNumber(json['amountCentavos'], 'amountCentavos'),
      decisionNote: _optionalText(json['decisionNote']),
      filedByYou: json['filedByYou'] == true,
    );
  }

  final int id;

  /// `requested`, `approved`, `settled` or `rejected`.
  final String status;

  /// The service fees; the convenience fee is not refunded.
  final int amountCentavos;

  /// Why it was rejected, or null.
  final String? decisionNote;
  final bool filedByYou;
}

/// RON-299: whether the client may cancel this paid booking and request a
/// refund. `allowed` shows the button; `contact_boq` means the appointment is
/// too close, a service was checked in or the refund period passed.
class ClientCancelRefundInfo {
  const ClientCancelRefundInfo({
    required this.availability,
    required this.refundCentavos,
    required this.minHoursBefore,
  });

  factory ClientCancelRefundInfo.fromJson(Map<String, dynamic> json) {
    return ClientCancelRefundInfo(
      availability: _text(json['availability'], 'availability'),
      refundCentavos: _wholeNumber(json['refundCentavos'], 'refundCentavos'),
      minHoursBefore: _wholeNumber(json['minHoursBefore'], 'minHoursBefore'),
    );
  }

  final String availability;
  final int refundCentavos;
  final int minHoursBefore;

  bool get allowed => availability == 'allowed';
}

/// How the booking was paid, shown on its detail screen.
class BookingPaymentInfo {
  const BookingPaymentInfo({
    required this.id,
    required this.amountCentavos,
    required this.convenienceFeeCentavos,
    required this.channelName,
    required this.status,
    required this.paidAt,
  });

  factory BookingPaymentInfo.fromJson(Map<String, dynamic> json) {
    return BookingPaymentInfo(
      id: _wholeNumber(json['id'], 'id'),
      amountCentavos: _wholeNumber(json['amountCentavos'], 'amountCentavos'),
      convenienceFeeCentavos: _wholeNumber(
        json['convenienceFeeCentavos'],
        'convenienceFeeCentavos',
      ),
      channelName: _optionalText(json['channelName']),
      status: _text(json['status'], 'status'),
      paidAt: _optionalInstant(json['paidAt'], 'paidAt'),
    );
  }

  final int id;
  final int amountCentavos;
  final int convenienceFeeCentavos;
  final String? channelName;
  final String status;
  final DateTime? paidAt;
}

/// The e-Receipt of a paid booking.
class BookingReceiptInfo {
  const BookingReceiptInfo({
    required this.id,
    required this.paymentId,
    required this.receiptNumber,
    required this.issuedAt,
  });

  factory BookingReceiptInfo.fromJson(Map<String, dynamic> json) {
    return BookingReceiptInfo(
      id: _wholeNumber(json['id'], 'id'),
      paymentId: _wholeNumber(json['paymentId'], 'paymentId'),
      receiptNumber: _text(json['receiptNumber'], 'receiptNumber'),
      issuedAt: _instant(json['issuedAt'], 'issuedAt'),
    );
  }

  final int id;

  /// The e-Receipt PDF is fetched by this id.
  final int paymentId;
  final String receiptNumber;
  final DateTime issuedAt;
}

/// A document issued for one of the booking's items.
class BookingDocumentInfo {
  const BookingDocumentInfo({
    required this.id,
    required this.bookingItemId,
    required this.serviceName,
    required this.documentType,
    required this.documentNumber,
    required this.status,
    required this.issuedAt,
    required this.validUntil,
  });

  factory BookingDocumentInfo.fromJson(Map<String, dynamic> json) {
    return BookingDocumentInfo(
      id: _wholeNumber(json['id'], 'id'),
      bookingItemId: _wholeNumber(json['bookingItemId'], 'bookingItemId'),
      serviceName: _text(json['serviceName'], 'serviceName'),
      documentType: _text(json['documentType'], 'documentType'),
      documentNumber: _text(json['documentNumber'], 'documentNumber'),
      status: _text(json['status'], 'status'),
      issuedAt: _instant(json['issuedAt'], 'issuedAt'),
      validUntil: _optionalText(json['validUntil']),
    );
  }

  final int id;
  final int bookingItemId;
  final String serviceName;
  final String documentType;
  final String documentNumber;
  final String status;
  final DateTime issuedAt;

  /// The last valid day (YYYY-MM-DD), or null when it does not expire.
  final String? validUntil;
}

/// One Booking with its payment, e-Receipt and issued documents.
class BookingDetail {
  const BookingDetail({
    required this.summary,
    required this.payment,
    required this.receipt,
    required this.documents,
    this.refund,
    this.clientCancelRefund,
  });

  /// The detail answer holds everything the list row holds, so one reader
  /// serves both.
  factory BookingDetail.fromJson(Map<String, dynamic> json) {
    return BookingDetail(
      summary: BookingSummary.fromJson(json),
      payment: json['payment'] == null
          ? null
          : BookingPaymentInfo.fromJson(asJsonMap(json['payment'])),
      receipt: json['receipt'] == null
          ? null
          : BookingReceiptInfo.fromJson(asJsonMap(json['receipt'])),
      documents: [
        for (final document in asJsonList(json['documents'] ?? const []))
          BookingDocumentInfo.fromJson(asJsonMap(document)),
      ],
      refund: json['refund'] == null
          ? null
          : BookingRefundInfo.fromJson(asJsonMap(json['refund'])),
      clientCancelRefund: json['clientCancelRefund'] == null
          ? null
          : ClientCancelRefundInfo.fromJson(
              asJsonMap(json['clientCancelRefund']),
            ),
    );
  }

  final BookingSummary summary;
  final BookingPaymentInfo? payment;
  final BookingReceiptInfo? receipt;
  final List<BookingDocumentInfo> documents;

  /// RON-299: the latest refund request, or null.
  final BookingRefundInfo? refund;

  /// RON-299: set only for a paid booking with no refund open or settled.
  final ClientCancelRefundInfo? clientCancelRefund;
}

/// One document in "My Documents".
class DocumentSummary {
  const DocumentSummary({
    required this.id,
    required this.documentType,
    required this.documentNumber,
    required this.status,
    required this.issuedAt,
    required this.validUntil,
    required this.serviceName,
    required this.locationName,
    required this.referenceNumber,
  });

  factory DocumentSummary.fromJson(Map<String, dynamic> json) {
    return DocumentSummary(
      id: _wholeNumber(json['id'], 'id'),
      documentType: _text(json['documentType'], 'documentType'),
      documentNumber: _text(json['documentNumber'], 'documentNumber'),
      status: _text(json['status'], 'status'),
      issuedAt: _instant(json['issuedAt'], 'issuedAt'),
      validUntil: _optionalText(json['validUntil']),
      serviceName: _text(json['serviceName'], 'serviceName'),
      locationName: _text(json['locationName'], 'locationName'),
      referenceNumber: _text(json['referenceNumber'], 'referenceNumber'),
    );
  }

  final int id;
  final String documentType;
  final String documentNumber;

  /// `valid`, `revoked` or `superseded`.
  final String status;
  final DateTime issuedAt;

  /// The last valid day (YYYY-MM-DD), or null when it does not expire.
  final String? validUntil;
  final String serviceName;
  final String locationName;

  /// The booking this document came from.
  final String referenceNumber;

  bool get isValid => status == 'valid';
}

/// The list answer: `{bookings: [...]}`.
List<BookingSummary> readMyBookings(Object? body) {
  final map = asJsonMap(body);
  return [
    for (final item in asJsonList(map['bookings']))
      BookingSummary.fromJson(asJsonMap(item)),
  ];
}

/// The list answer: `{documents: [...]}`.
List<DocumentSummary> readMyDocuments(Object? body) {
  final map = asJsonMap(body);
  return [
    for (final item in asJsonList(map['documents']))
      DocumentSummary.fromJson(asJsonMap(item)),
  ];
}
