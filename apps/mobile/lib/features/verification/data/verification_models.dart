/// What the server says about a document whose QR code was scanned.
library;

String _text(Object? value, String name) {
  if (value is String) return value;
  throw FormatException('Expected text for "$name"');
}

String? _optionalText(Object? value) =>
    value is String && value.isNotEmpty ? value : null;

DateTime _instant(Object? value, String name) {
  if (value is String) {
    final parsed = DateTime.tryParse(value);
    if (parsed != null) return parsed.toUtc();
  }
  throw FormatException('Expected a date for "$name"');
}

DateTime? _optionalInstant(Object? value) {
  if (value is String) return DateTime.tryParse(value)?.toUtc();
  return null;
}

/// The public facts of one issued document.
///
/// The holder's name arrives already partly hidden; the app shows it as it
/// is.
class DocumentVerification {
  const DocumentVerification({
    required this.documentType,
    required this.documentTitle,
    required this.documentNumber,
    required this.holderName,
    required this.issuingLocation,
    required this.issuedAt,
    required this.status,
    required this.validUntil,
    required this.statusChangedAt,
    required this.analysisOutcome,
  });

  factory DocumentVerification.fromJson(Object? body) {
    if (body is! Map) throw const FormatException('Expected an object');
    final json = Map<String, dynamic>.from(body);
    return DocumentVerification(
      documentType: _text(json['documentType'], 'documentType'),
      documentTitle: _text(json['documentTitle'], 'documentTitle'),
      documentNumber: _text(json['documentNumber'], 'documentNumber'),
      holderName: _text(json['holderName'], 'holderName'),
      issuingLocation: _text(json['issuingLocation'], 'issuingLocation'),
      issuedAt: _instant(json['issuedAt'], 'issuedAt'),
      status: _text(json['status'], 'status'),
      validUntil: _optionalText(json['validUntil']),
      statusChangedAt: _optionalInstant(json['statusChangedAt']),
      analysisOutcome: _optionalText(json['analysisOutcome']),
    );
  }

  final String documentType;
  final String documentTitle;
  final String documentNumber;
  final String holderName;
  final String issuingLocation;
  final DateTime issuedAt;

  /// `valid`, `revoked`, `superseded` or `expired`.
  final String status;

  /// The last valid day (YYYY-MM-DD), or null when it does not expire.
  final String? validUntil;

  /// When a revoked or replaced document changed status.
  final DateTime? statusChangedAt;

  /// `pass` or `fail`, for a water analysis certificate.
  final String? analysisOutcome;

  bool get isValid => status == 'valid';
}

/// The public facts of one e-Receipt: no name, only what the receipt itself
/// says.
class ReceiptVerification {
  const ReceiptVerification({
    required this.receiptNumber,
    required this.amountCentavos,
    required this.issuedAt,
    required this.status,
    this.isSimulated = false,
  });

  factory ReceiptVerification.fromJson(Object? body) {
    if (body is! Map) throw const FormatException('Expected an object');
    final json = Map<String, dynamic>.from(body);
    final amount = json['amountCentavos'];
    if (amount is! num || amount != amount.roundToDouble()) {
      throw const FormatException(
        'Expected a whole number for "amountCentavos"',
      );
    }
    return ReceiptVerification(
      receiptNumber: _text(json['receiptNumber'], 'receiptNumber'),
      amountCentavos: amount.toInt(),
      issuedAt: _instant(json['issuedAt'], 'issuedAt'),
      status: _text(json['status'], 'status'),
      isSimulated: json['isSimulated'] == true,
    );
  }

  final String receiptNumber;
  final int amountCentavos;
  final DateTime issuedAt;

  /// `valid`, or `refunded` once the payment was returned.
  final String status;

  /// A demo receipt for a simulated payment: no real money was paid.
  final bool isSimulated;

  bool get isValid => status == 'valid';
}
