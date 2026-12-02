import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/verification/data/verification_models.dart';

import 'fakes.dart';

void main() {
  test('reads a valid document', () {
    final document = DocumentVerification.fromJson(verificationJson());

    expect(document.documentTitle, 'Medical Certificate');
    expect(document.documentNumber, 'PEC-MNL-000012');
    expect(document.holderName, 'J*** D*** C***');
    expect(document.issuingLocation, 'Manila');
    expect(document.issuedAt, DateTime.utc(2026, 12, 3, 6));
    expect(document.validUntil, '2027-12-03');
    expect(document.isValid, isTrue);
    expect(document.statusChangedAt, isNull);
    expect(document.analysisOutcome, isNull);
  });

  test('reads a revoked document with when it changed', () {
    final document = DocumentVerification.fromJson(
      verificationJson(
        status: 'revoked',
        statusChangedAt: '2026-12-10T01:00:00.000Z',
      ),
    );

    expect(document.isValid, isFalse);
    expect(document.status, 'revoked');
    expect(document.statusChangedAt, DateTime.utc(2026, 12, 10, 1));
  });

  test('a document that does not expire has no last day', () {
    final document = DocumentVerification.fromJson(
      verificationJson(validUntil: null),
    );
    expect(document.validUntil, isNull);
  });

  test('keeps a water analysis outcome', () {
    final document = DocumentVerification.fromJson(
      verificationJson(analysisOutcome: 'pass'),
    );
    expect(document.analysisOutcome, 'pass');
  });

  test('accepts an issue date without a time', () {
    final document = DocumentVerification.fromJson({
      ...verificationJson(),
      'issuedAt': '2026-12-03',
    });
    expect(document.issuedAt.year, 2026);
  });

  test('refuses an answer that is not an object or lacks a number', () {
    expect(
      () => DocumentVerification.fromJson('nothing'),
      throwsFormatException,
    );
    final json = verificationJson()..remove('documentNumber');
    expect(() => DocumentVerification.fromJson(json), throwsFormatException);
  });

  group('ReceiptVerification', () {
    test('reads a valid receipt', () {
      final receipt = ReceiptVerification.fromJson(receiptVerificationJson());

      expect(receipt.receiptNumber, 'QSPS-R-261202-000033');
      expect(receipt.amountCentavos, 51500);
      expect(receipt.issuedAt, DateTime.utc(2026, 12, 2, 1, 51));
      expect(receipt.isValid, isTrue);
    });

    test('knows a refunded receipt', () {
      final receipt = ReceiptVerification.fromJson(
        receiptVerificationJson(status: 'refunded'),
      );
      expect(receipt.isValid, isFalse);
    });

    test('refuses an amount that is not whole centavos', () {
      expect(
        () => ReceiptVerification.fromJson({
          ...receiptVerificationJson(),
          'amountCentavos': 10.5,
        }),
        throwsFormatException,
      );
    });

    test('refuses an answer that is not an object', () {
      expect(() => ReceiptVerification.fromJson(1), throwsFormatException);
    });
  });
}
