import 'package:dio/dio.dart';
import 'package:mobile/features/verification/data/verification_models.dart';
import 'package:mobile/features/verification/data/verification_repository.dart';

/// A verification repository the tests control.
class FakeVerificationRepository extends VerificationRepository {
  FakeVerificationRepository() : super(Dio());

  Future<DocumentVerification> Function(String token)? onToken;
  Future<DocumentVerification> Function(String content)? onOther;
  Future<DocumentVerification> Function(String number, String code)? onNumber;
  Future<ReceiptVerification> Function(String token)? onReceipt;

  final List<String> tokens = [];
  final List<String> others = [];
  final List<String> receipts = [];
  final List<({String number, String code})> numbers = [];

  @override
  Future<DocumentVerification> byToken(String token) {
    tokens.add(token);
    return onToken!(token);
  }

  @override
  Future<DocumentVerification> byOtherContent(String content) {
    others.add(content);
    return onOther!(content);
  }

  @override
  Future<ReceiptVerification> receiptByToken(String token) {
    receipts.add(token);
    return onReceipt!(token);
  }

  @override
  Future<DocumentVerification> byNumberAndCode({
    required String documentNumber,
    required String code,
  }) {
    numbers.add((number: documentNumber, code: code));
    return onNumber!(documentNumber, code);
  }
}

/// What the verification endpoint sends for a good document.
Map<String, dynamic> verificationJson({
  String status = 'valid',
  String? validUntil = '2027-12-03',
  String? statusChangedAt,
  String? analysisOutcome,
}) => {
  'documentType': 'pe-medical-certificate',
  'documentTitle': 'Medical Certificate',
  'documentNumber': 'PEC-MNL-000012',
  'holderName': 'J*** D*** C***',
  'issuingLocation': 'Manila',
  'issuedAt': '2026-12-03T06:00:00.000Z',
  'status': status,
  'validUntil': validUntil,
  'statusChangedAt': statusChangedAt,
  'analysisOutcome': analysisOutcome,
};

/// What the receipt verification endpoint sends.
Map<String, dynamic> receiptVerificationJson({String status = 'valid'}) => {
  'receiptNumber': 'QSPS-R-261202-000033',
  'amountCentavos': 51500,
  'issuedAt': '2026-12-02T01:51:00.000Z',
  'status': status,
};

ReceiptVerification receiptVerificationOf({String status = 'valid'}) =>
    ReceiptVerification.fromJson(receiptVerificationJson(status: status));

DocumentVerification verificationOf({
  String status = 'valid',
  String? validUntil = '2027-12-03',
  String? statusChangedAt,
  String? analysisOutcome,
}) => DocumentVerification.fromJson(
  verificationJson(
    status: status,
    validUntil: validUntil,
    statusChangedAt: statusChangedAt,
    analysisOutcome: analysisOutcome,
  ),
);

/// A 22-character token such as a document's QR code holds.
const String token = 'AbCdEfGhIjKlMnOpQrStUv';
