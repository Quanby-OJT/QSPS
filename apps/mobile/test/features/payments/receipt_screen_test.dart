import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/bookings/data/booking_failures.dart';
import 'package:mobile/features/payments/data/payment_models.dart';
import 'package:mobile/features/payments/presentation/providers/payments_providers.dart';
import 'package:mobile/features/payments/presentation/providers/receipt_providers.dart';
import 'package:mobile/features/payments/presentation/screens/receipt_screen.dart';

import 'fakes.dart';

const args = ReceiptArgs(paymentId: 7, receiptNumber: 'RCP-2026-0007');

Future<void> pump(
  WidgetTester tester,
  FakePaymentsRepository repository, {
  ReceiptSaver? saver,
}) async {
  tester.view.physicalSize = const Size(800, 2000);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.resetPhysicalSize);
  addTearDown(tester.view.resetDevicePixelRatio);

  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        paymentsRepositoryProvider.overrideWithValue(repository),
        // The real viewer needs the phone's PDF libraries.
        receiptViewBuilderProvider.overrideWithValue(
          (file) => Text('PDF on screen: ${file.bytes.length} bytes'),
        ),
        if (saver != null) receiptSaverProvider.overrideWithValue(saver),
      ],
      child: const MaterialApp(home: ReceiptScreen(args: args)),
    ),
  );
  await tester.pumpAndSettle();
}

void main() {
  late FakePaymentsRepository repository;

  setUp(() => repository = FakePaymentsRepository());

  testWidgets('fetches the receipt of this payment and shows it', (
    tester,
  ) async {
    repository.onReceipt = (id, number) async {
      expect(id, 7);
      expect(number, 'RCP-2026-0007');
      return receiptFileOf();
    };
    await pump(tester, repository);

    expect(repository.receiptFetches, 1);
    expect(find.text('RCP-2026-0007'), findsOneWidget);
    expect(find.textContaining('PDF on screen'), findsOneWidget);
    expect(find.text('Download PDF'), findsOneWidget);
  });

  testWidgets('download hands the PDF to the save dialog', (tester) async {
    repository.onReceipt = (_, _) async => receiptFileOf();
    final saved = <ReceiptFile>[];
    await pump(
      tester,
      repository,
      saver: (file) async {
        saved.add(file);
        return '/storage/emulated/0/Download/${file.fileName}';
      },
    );

    await tester.tap(find.text('Download PDF'));
    await tester.pump();
    await tester.pumpAndSettle();

    expect(saved, hasLength(1));
    expect(saved.single.fileName, 'RCP-2026-0007.pdf');
    expect(saved.single.bytes, receiptFileOf().bytes);
    // It does not fetch the receipt a second time.
    expect(repository.receiptFetches, 1);
  });

  testWidgets('closing the save dialog is not an error', (tester) async {
    repository.onReceipt = (_, _) async => receiptFileOf();
    var asked = 0;
    await pump(
      tester,
      repository,
      saver: (_) async {
        asked++;
        return null;
      },
    );

    await tester.tap(find.text('Download PDF'));
    await tester.pumpAndSettle();

    expect(asked, 1);
    expect(find.text('Could not save'), findsNothing);
    // Still there to try again.
    expect(find.text('Download PDF'), findsOneWidget);
  });

  testWidgets('a receipt that is not ready says so and can be retried', (
    tester,
  ) async {
    var tries = 0;
    var saves = 0;
    repository.onReceipt = (_, _) async {
      tries++;
      if (tries == 1) {
        throw const BookingFailure(
          'The e-Receipt is not available yet. Check again in a moment.',
          status: 404,
        );
      }
      return receiptFileOf();
    };
    await pump(
      tester,
      repository,
      saver: (_) async {
        saves++;
        return 'saved';
      },
    );

    expect(
      find.text('The e-Receipt is not available yet. Check again in a moment.'),
      findsOneWidget,
    );
    expect(find.textContaining('PDF on screen'), findsNothing);

    // Nothing to download until it loads.
    await tester.tap(find.text('Download PDF'), warnIfMissed: false);
    await tester.pump();
    expect(saves, 0);

    await tester.tap(find.text('Try again'));
    await tester.pumpAndSettle();

    expect(find.textContaining('PDF on screen'), findsOneWidget);
    expect(tries, 2);
  });
}
