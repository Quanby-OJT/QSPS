import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/payments/data/payment_models.dart';
import 'package:mobile/features/payments/presentation/providers/payments_providers.dart';
import 'package:mobile/features/payments/presentation/providers/receipt_actions.dart';
import 'package:mobile/features/payments/presentation/providers/receipt_providers.dart';
import 'package:mobile/features/payments/presentation/screens/receipt_screen.dart';

import 'fakes.dart';

/// Records what the screen asked the share and print sheets to do.
class FakeReceiptActions implements ReceiptActions {
  final List<ReceiptFile> shared = [];
  final List<ReceiptFile> printed = [];
  Object? shareError;
  Object? printError;
  bool shareOpens = true;

  @override
  Future<bool> share(ReceiptFile file, {Rect? origin}) async {
    if (shareError != null) throw shareError!;
    shared.add(file);
    return shareOpens;
  }

  @override
  Future<bool> printFile(ReceiptFile file) async {
    if (printError != null) throw printError!;
    printed.add(file);
    return true;
  }
}

const _args = ReceiptArgs(paymentId: 7, receiptNumber: 'RCP-2026-0007');

Future<void> _pump(
  WidgetTester tester,
  FakePaymentsRepository repository,
  FakeReceiptActions actions,
) async {
  tester.view.physicalSize = const Size(800, 2000);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.resetPhysicalSize);
  addTearDown(tester.view.resetDevicePixelRatio);

  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        paymentsRepositoryProvider.overrideWithValue(repository),
        receiptViewBuilderProvider.overrideWithValue(
          (file) => Text('PDF on screen: ${file.bytes.length} bytes'),
        ),
        receiptActionsProvider.overrideWithValue(actions),
      ],
      child: const MaterialApp(home: ReceiptScreen(args: _args)),
    ),
  );
  await tester.pumpAndSettle();
}

void main() {
  late FakePaymentsRepository repository;
  late FakeReceiptActions actions;

  setUp(() {
    repository = FakePaymentsRepository();
    actions = FakeReceiptActions();
  });

  testWidgets('the receipt has Download, Share and Print', (tester) async {
    repository.onReceipt = (_, _) async => receiptFileOf();
    await _pump(tester, repository, actions);

    expect(find.text('Download PDF'), findsOneWidget);
    expect(find.text('Share'), findsOneWidget);
    expect(find.text('Print'), findsOneWidget);
  });

  testWidgets('Share hands the loaded PDF to the share sheet', (tester) async {
    repository.onReceipt = (_, _) async => receiptFileOf();
    await _pump(tester, repository, actions);

    await tester.tap(find.text('Share'));
    await tester.pumpAndSettle();

    expect(actions.shared, hasLength(1));
    expect(actions.shared.single.fileName, 'RCP-2026-0007.pdf');
    expect(actions.shared.single.bytes, receiptFileOf().bytes);
    // The PDF is not fetched again.
    expect(repository.receiptFetches, 1);
  });

  testWidgets('Print sends the loaded PDF to the print dialog', (tester) async {
    repository.onReceipt = (_, _) async => receiptFileOf();
    await _pump(tester, repository, actions);

    await tester.tap(find.text('Print'));
    await tester.pumpAndSettle();

    expect(actions.printed, hasLength(1));
    expect(actions.printed.single.fileName, 'RCP-2026-0007.pdf');
  });

  testWidgets('Share and Print wait until the receipt has loaded', (
    tester,
  ) async {
    repository.onReceipt = (_, _) async =>
        throw Exception('not ready'); // becomes a failed lookup
    await _pump(tester, repository, actions);

    await tester.tap(find.text('Share'), warnIfMissed: false);
    await tester.tap(find.text('Print'), warnIfMissed: false);
    await tester.pumpAndSettle();

    expect(actions.shared, isEmpty);
    expect(actions.printed, isEmpty);
  });

  testWidgets('a share sheet that cannot open says what to do instead', (
    tester,
  ) async {
    repository.onReceipt = (_, _) async => receiptFileOf();
    actions.shareOpens = false;
    await _pump(tester, repository, actions);

    await tester.tap(find.text('Share'));
    await tester.pumpAndSettle();

    expect(find.text(kReceiptShareFailedMessage), findsOneWidget);
  });

  testWidgets('a printer error says what to do instead', (tester) async {
    repository.onReceipt = (_, _) async => receiptFileOf();
    actions.printError = Exception('no print service');
    await _pump(tester, repository, actions);

    await tester.tap(find.text('Print'));
    await tester.pumpAndSettle();

    expect(find.text(kReceiptPrintFailedMessage), findsOneWidget);
    // Still there to try again.
    expect(find.text('Print'), findsOneWidget);
  });
}
