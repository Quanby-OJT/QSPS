import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/bookings/data/booking_failures.dart';
import 'package:mobile/features/history/data/history_failures.dart';
import 'package:mobile/features/verification/data/verification_failures.dart';
import 'package:mobile/features/verification/presentation/providers/verification_providers.dart';
import 'package:mobile/features/verification/presentation/screens/verification_screen.dart';

import 'fakes.dart';

Future<void> pump(
  WidgetTester tester,
  FakeVerificationRepository repository,
  VerifyRequest request,
) async {
  tester.view.physicalSize = const Size(800, 2000);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.resetPhysicalSize);
  addTearDown(tester.view.resetDevicePixelRatio);

  await tester.pumpWidget(
    ProviderScope(
      overrides: [verificationRepositoryProvider.overrideWithValue(repository)],
      child: MaterialApp(
        home: VerificationScreen(args: VerificationArgs(request: request)),
      ),
    ),
  );
  await tester.pumpAndSettle();
}

void main() {
  late FakeVerificationRepository repository;

  setUp(() => repository = FakeVerificationRepository());

  group('a scanned document of this system', () {
    testWidgets('that is valid says so, with its details', (tester) async {
      repository.onToken = (_) async => verificationOf();
      await pump(
        tester,
        repository,
        scannedRequest('https://qsps.boq.gov.ph/verify/$token'),
      );

      expect(repository.tokens, [token]);
      expect(find.text('Valid document'), findsOneWidget);
      expect(find.text('Medical Certificate'), findsOneWidget);
      expect(find.text('PEC-MNL-000012'), findsOneWidget);
      expect(find.text('J*** D*** C***'), findsOneWidget);
      expect(find.text('Manila'), findsOneWidget);
      expect(find.text('Thursday, December 3, 2026'), findsOneWidget);
      expect(find.text('Friday, December 3, 2027'), findsOneWidget);
      expect(find.textContaining('partly hidden'), findsOneWidget);
    });

    testWidgets('that was revoked says so and when', (tester) async {
      repository.onToken = (_) async => verificationOf(
        status: 'revoked',
        statusChangedAt: '2026-12-10T01:00:00.000Z',
      );
      await pump(tester, repository, scannedRequest(token));

      expect(find.text('Revoked document'), findsOneWidget);
      expect(find.text('Valid document'), findsNothing);
      expect(find.text('Status changed on'), findsOneWidget);
      expect(find.text('Thursday, December 10, 2026'), findsOneWidget);
    });

    testWidgets('that has expired says so', (tester) async {
      repository.onToken = (_) async => verificationOf(status: 'expired');
      await pump(tester, repository, scannedRequest(token));

      expect(find.text('Expired document'), findsOneWidget);
      expect(find.text('Valid document'), findsNothing);
    });

    testWidgets('that was replaced says it is not the current one', (
      tester,
    ) async {
      repository.onToken = (_) async => verificationOf(status: 'superseded');
      await pump(tester, repository, scannedRequest(token));

      expect(find.text('Not the current document'), findsOneWidget);
      expect(find.text('Replaced by a newer document'), findsOneWidget);
      expect(find.text('Valid document'), findsNothing);
    });

    testWidgets('with a water analysis shows whether it passed', (
      tester,
    ) async {
      repository.onToken = (_) async => verificationOf(analysisOutcome: 'fail');
      await pump(tester, repository, scannedRequest(token));

      expect(find.text('Analysis result'), findsOneWidget);
      expect(find.text('Did not pass'), findsOneWidget);
    });

    testWidgets('that never expires shows no last day', (tester) async {
      repository.onToken = (_) async => verificationOf(validUntil: null);
      await pump(tester, repository, scannedRequest(token));

      expect(find.text('Valid until'), findsNothing);
    });
  });

  group('other scanned codes', () {
    testWidgets('an old-system document is checked by its content', (
      tester,
    ) async {
      repository.onOther = (_) async => verificationOf();
      await pump(tester, repository, scannedRequest('BOQ|2019|000123'));

      expect(repository.others, ['BOQ|2019|000123']);
      expect(repository.tokens, isEmpty);
      expect(find.text('Valid document'), findsOneWidget);
    });

    testWidgets('a code the server does not know is not a BOQ document', (
      tester,
    ) async {
      repository.onOther = (_) async => throw const VerificationNotFound();
      await pump(tester, repository, scannedRequest('https://example.com/x'));

      expect(find.text('Cannot verify this code'), findsOneWidget);
      expect(
        find.textContaining('Bureau of Quarantine document'),
        findsOneWidget,
      );
      expect(find.text('Valid document'), findsNothing);
    });

    testWidgets('an e-Receipt code is checked as a receipt', (tester) async {
      repository.onReceipt = (_) async => receiptVerificationOf();
      await pump(
        tester,
        repository,
        scannedRequest('https://qsps.boq.gov.ph/receipts/verify/$token'),
      );

      expect(repository.receipts, [token]);
      expect(repository.tokens, isEmpty);
      expect(find.text('Valid e-Receipt'), findsOneWidget);
      expect(find.text('QSPS-R-261202-000033'), findsOneWidget);
      expect(find.text('₱515.00'), findsOneWidget);
      expect(find.text('Wednesday, December 2, 2026'), findsOneWidget);
      expect(find.text('Valid document'), findsNothing);
    });

    testWidgets('a refunded e-Receipt says so', (tester) async {
      repository.onReceipt = (_) async =>
          receiptVerificationOf(status: 'refunded');
      await pump(
        tester,
        repository,
        scannedRequest('https://qsps.boq.gov.ph/receipts/verify/$token'),
      );

      expect(find.text('Refunded e-Receipt'), findsOneWidget);
      expect(find.text('Valid e-Receipt'), findsNothing);
    });

    testWidgets('an e-Receipt the server does not know is not verified', (
      tester,
    ) async {
      repository.onReceipt = (_) async => throw const VerificationNotFound();
      await pump(
        tester,
        repository,
        scannedRequest('https://qsps.boq.gov.ph/receipts/verify/$token'),
      );

      expect(find.text('Cannot verify this code'), findsOneWidget);
      expect(find.text('Valid e-Receipt'), findsNothing);
    });

    testWidgets('text too long to be a document is unreadable', (tester) async {
      await pump(tester, repository, scannedRequest('x' * 600));

      expect(find.text(kUnreadableCodeMessage), findsOneWidget);
      expect(repository.others, isEmpty);
    });
  });

  group('a typed document number and code', () {
    testWidgets('are checked together', (tester) async {
      repository.onNumber = (_, _) async => verificationOf();
      await pump(
        tester,
        repository,
        typedRequest(documentNumber: 'PEC-MNL-000012', code: 'QrStUv12'),
      );

      expect(repository.numbers, [
        (number: 'PEC-MNL-000012', code: 'QrStUv12'),
      ]);
      expect(find.text('Valid document'), findsOneWidget);
    });

    testWidgets('that match nothing are not a document', (tester) async {
      repository.onNumber = (_, _) async => throw const VerificationNotFound();
      await pump(
        tester,
        repository,
        typedRequest(documentNumber: 'NOPE', code: '12345678'),
      );

      expect(find.text('Cannot verify this code'), findsOneWidget);
    });
  });

  group('when the check cannot be done', () {
    testWidgets('no connection says so and can be retried', (tester) async {
      var tries = 0;
      repository.onToken = (_) async {
        tries++;
        if (tries == 1) throw const HistoryNetworkFailure();
        return verificationOf();
      };
      await pump(tester, repository, scannedRequest(token));

      expect(
        find.text('There is no connection. Check your internet and try again.'),
        findsOneWidget,
      );
      expect(find.text('Valid document'), findsNothing);

      await tester.tap(find.text('Try again'));
      await tester.pumpAndSettle();

      expect(find.text('Valid document'), findsOneWidget);
      expect(tries, 2);
    });

    testWidgets('too many checks says to wait', (tester) async {
      repository.onToken = (_) async => throw const VerificationRateLimited();
      await pump(tester, repository, scannedRequest(token));

      expect(find.textContaining('Wait a minute'), findsOneWidget);
    });

    testWidgets('an answer the app cannot use is reported, not shown', (
      tester,
    ) async {
      repository.onToken = (_) async =>
          throw const BookingFailure(kUnexpectedAnswerMessage);
      await pump(tester, repository, scannedRequest(token));

      expect(find.text(kUnexpectedAnswerMessage), findsOneWidget);
      expect(find.text('Valid document'), findsNothing);
    });
  });
}
