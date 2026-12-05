import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/payments/presentation/widgets/payment_brand.dart';
import 'package:mobile/features/verification/data/scan_parser.dart';
import 'package:mobile/features/verification/data/verification_models.dart';
import 'package:mobile/features/verification/data/verification_failures.dart';
import 'package:mobile/features/verification/presentation/providers/verification_providers.dart';
import 'package:mobile/features/verification/presentation/screens/verification_screen.dart';

import 'fakes.dart';

const _receiptToken = 'Rk3x9QpLm2Zt7VbN4sWy8Hc';
const _receiptUrl = 'https://qsps.example.test/receipts/verify/$_receiptToken';

Future<void> _pump(
  WidgetTester tester,
  FakeVerificationRepository repository,
  String scanned,
) async {
  tester.view.physicalSize = const Size(800, 2000);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.resetPhysicalSize);
  addTearDown(tester.view.resetDevicePixelRatio);
  await tester.pumpWidget(
    ProviderScope(
      overrides: [verificationRepositoryProvider.overrideWithValue(repository)],
      child: MaterialApp(
        home: VerificationScreen(
          args: VerificationArgs(request: scannedRequest(scanned)),
        ),
      ),
    ),
  );
  await tester.pumpAndSettle();
}

void main() {
  group('reading the QR code printed on an e-Receipt', () {
    test('the address the server prints is a receipt code', () {
      final code = parseScannedCode(_receiptUrl);
      expect(code, isA<ReceiptCode>());
      expect((code as ReceiptCode).token, _receiptToken);
    });

    test('a trailing slash or a query string does not matter', () {
      expect(
        (parseScannedCode('$_receiptUrl/') as ReceiptCode).token,
        _receiptToken,
      );
      expect(
        (parseScannedCode('$_receiptUrl?utm=print') as ReceiptCode).token,
        _receiptToken,
      );
    });

    test('a local http address used in development also works', () {
      final code = parseScannedCode(
        'http://10.0.2.2:3000/receipts/verify/$_receiptToken',
      );
      expect(code, isA<ReceiptCode>());
    });

    test('a token that is too short is not taken as a receipt', () {
      final code = parseScannedCode('https://x.test/receipts/verify/abc');
      expect(code, isNot(isA<ReceiptCode>()));
    });
  });

  group('the verification result of a scanned e-Receipt', () {
    late FakeVerificationRepository repository;

    setUp(() => repository = FakeVerificationRepository());

    testWidgets('a valid receipt says so, with its number and amount', (
      tester,
    ) async {
      repository.onReceipt = (_) async => receiptVerificationOf();
      await _pump(tester, repository, _receiptUrl);

      expect(repository.receipts, [_receiptToken]);
      expect(repository.tokens, isEmpty);
      expect(find.text('Valid e-Receipt'), findsOneWidget);
      expect(find.text('QSPS-R-261202-000033'), findsOneWidget);
      expect(find.text('₱515.00'), findsOneWidget);
    });

    testWidgets('a demo receipt is marked Demo', (tester) async {
      repository.onReceipt = (_) async => ReceiptVerification.fromJson({
        ...receiptVerificationJson(status: 'valid'),
        'isSimulated': true,
      });
      await _pump(tester, repository, _receiptUrl);

      expect(find.text('Valid e-Receipt'), findsOneWidget);
      expect(find.byType(DemoMarker), findsOneWidget);
      expect(find.textContaining('No real money was paid'), findsOneWidget);
    });

    testWidgets('a real receipt carries no Demo marker', (tester) async {
      repository.onReceipt = (_) async => receiptVerificationOf();
      await _pump(tester, repository, _receiptUrl);

      expect(find.byType(DemoMarker), findsNothing);
    });

    testWidgets('a refunded receipt is not shown as valid', (tester) async {
      repository.onReceipt = (_) async =>
          receiptVerificationOf(status: 'refunded');
      await _pump(tester, repository, _receiptUrl);

      expect(find.text('Refunded e-Receipt'), findsOneWidget);
      expect(find.text('Valid e-Receipt'), findsNothing);
    });

    testWidgets('a receipt the server does not know is invalid', (
      tester,
    ) async {
      repository.onReceipt = (_) async => throw const VerificationNotFound();
      await _pump(tester, repository, _receiptUrl);

      expect(find.text(kInvalidReceiptTitle), findsOneWidget);
      expect(find.text(kReceiptNotFoundMessage), findsOneWidget);
      expect(find.text('Valid e-Receipt'), findsNothing);
    });
  });
}
