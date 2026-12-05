import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/navigation/app_router.dart';
import 'package:mobile/features/payments/data/payment_models.dart';
import 'package:mobile/features/payments/presentation/providers/pay_controller.dart';
import 'package:mobile/features/payments/presentation/providers/payment_progress_controller.dart';
import 'package:mobile/features/payments/presentation/providers/payments_providers.dart';
import 'package:mobile/features/payments/presentation/providers/receipt_providers.dart';
import 'package:mobile/features/payments/presentation/screens/payment_return_screen.dart';
import 'package:mobile/features/payments/presentation/screens/payment_screen.dart';
import 'package:mobile/features/payments/presentation/screens/receipt_screen.dart';
import 'package:mobile/features/payments/presentation/widgets/payment_brand.dart';
import 'package:mobile/features/verification/data/verification_models.dart';

import 'fakes.dart';

const demoGcash = CheckoutChannel(
  code: 'gcash',
  name: 'GCash',
  convenienceFeeCentavos: 1500,
  totalCentavos: 51500,
  brand: 'gcash',
  colorHint: '#007dfe',
  isSimulated: true,
);
const realCard = CheckoutChannel(
  code: 'card',
  name: 'Visa / Mastercard',
  convenienceFeeCentavos: 2000,
  totalCentavos: 52000,
);

PaymentStatus demoStatus({
  String status = 'succeeded',
  String bookingStatus = 'paid',
  String? receiptNumber = 'QSPS-R-261206-000007',
  String? transactionNumber = 'GC-261206-7Q4K9M2X',
  bool isSimulated = true,
}) => PaymentStatus(
  paymentId: 7,
  bookingId: 41,
  referenceNumber: 'QSPS-261202-7YLJFX',
  status: status,
  bookingStatus: bookingStatus,
  amountCentavos: 51500,
  receiptNumber: receiptNumber,
  channelCode: 'gcash',
  transactionNumber: transactionNumber,
  isSimulated: isSimulated,
);

void main() {
  group('reading the demo fields', () {
    test('a channel reads brand, colour and the simulator flag', () {
      final channel = CheckoutChannel.fromJson({
        'code': 'gcash',
        'name': 'GCash',
        'convenienceFeeCentavos': 1500,
        'totalCentavos': 51500,
        'brand': 'gcash',
        'colorHint': '#007dfe',
        'isSimulated': true,
      });
      expect(channel.brand, 'gcash');
      expect(channel.colorHint, '#007dfe');
      expect(channel.isSimulated, isTrue);
    });

    test('a server without the demo fields still works', () {
      final channel = CheckoutChannel.fromJson({
        'code': 'card',
        'name': 'Card',
        'convenienceFeeCentavos': 0,
        'totalCentavos': 50000,
      });
      expect(channel.brand, isNull);
      expect(channel.colorHint, isNull);
      expect(channel.isSimulated, isFalse);

      final status = PaymentStatus.fromJson({
        'paymentId': 7,
        'bookingId': 41,
        'referenceNumber': 'QSPS-261202-7YLJFX',
        'status': 'pending',
        'bookingStatus': 'pending_payment',
        'amountCentavos': 51500,
        'receiptNumber': null,
      });
      expect(status.transactionNumber, isNull);
      expect(status.channelCode, isNull);
      expect(status.isSimulated, isFalse);

      final receipt = ReceiptVerification.fromJson({
        'receiptNumber': 'R-1',
        'amountCentavos': 100,
        'issuedAt': '2026-12-02T01:51:00.000Z',
        'status': 'valid',
      });
      expect(receipt.isSimulated, isFalse);
    });

    test('a payment reads its transaction number and Demo flag', () {
      final status = PaymentStatus.fromJson({
        'paymentId': 7,
        'bookingId': 41,
        'referenceNumber': 'QSPS-261202-7YLJFX',
        'status': 'succeeded',
        'bookingStatus': 'paid',
        'amountCentavos': 51500,
        'receiptNumber': 'R-1',
        'channelCode': 'gcash',
        'transactionNumber': 'GC-261206-7Q4K9M2X',
        'isSimulated': true,
      });
      expect(status.transactionNumber, 'GC-261206-7Q4K9M2X');
      expect(status.channelCode, 'gcash');
      expect(status.isSimulated, isTrue);
    });

    test('a brand colour is read only in #rrggbb form', () {
      expect(brandAccent('#007dfe'), isNotNull);
      expect(brandAccent('007dfe'), isNull);
      expect(brandAccent('#07f'), isNull);
      expect(brandAccent(null), isNull);
    });
  });

  group('choosing how to pay', () {
    Future<void> pumpPay(WidgetTester tester, List<CheckoutChannel> channels) {
      final repository = FakePaymentsRepository()
        ..onChannels = ((_) async => channelsOf(channels: channels));
      tester.view.physicalSize = const Size(800, 2400);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      return tester
          .pumpWidget(
            ProviderScope(
              overrides: [
                paymentsRepositoryProvider.overrideWithValue(repository),
              ],
              child: const MaterialApp(
                home: PaymentScreen(args: PayArgs(bookingId: 41)),
              ),
            ),
          )
          .then((_) => tester.pumpAndSettle());
    }

    testWidgets('every channel shows its fee and total before paying', (
      tester,
    ) async {
      await pumpPay(tester, const [demoGcash, realCard]);

      expect(find.text('+ ₱15.00 convenience fee'), findsOneWidget);
      expect(find.text('₱515.00'), findsOneWidget);
      expect(find.text('+ ₱20.00 convenience fee'), findsOneWidget);
      expect(find.text('₱520.00'), findsOneWidget);
    });

    testWidgets('only a simulated channel carries the Demo marker', (
      tester,
    ) async {
      await pumpPay(tester, const [demoGcash, realCard]);

      final demoTile = find.byKey(const ValueKey('channel-gcash'));
      final cardTile = find.byKey(const ValueKey('channel-card'));
      expect(
        find.descendant(of: demoTile, matching: find.byType(DemoMarker)),
        findsOneWidget,
      );
      expect(
        find.descendant(of: cardTile, matching: find.byType(DemoMarker)),
        findsNothing,
      );
      expect(find.textContaining('no real money is moved'), findsOneWidget);
    });

    testWidgets('without demo fields there is no Demo marker', (tester) async {
      await pumpPay(tester, const [realCard]);
      expect(find.byType(DemoMarker), findsNothing);
      expect(find.textContaining('no real money'), findsNothing);
    });
  });

  group('after checkout', () {
    late FakePaymentsRepository repository;
    late List<Object?> paid;

    Future<ProviderContainer> pumpReturn(
      WidgetTester tester, {
      bool leftEarly = false,
    }) async {
      tester.view.physicalSize = const Size(800, 2400);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      paid = [];
      final container = ProviderContainer(
        overrides: [
          paymentsRepositoryProvider.overrideWithValue(repository),
          paymentPollDelayProvider.overrideWithValue((_) async {}),
          receiptViewBuilderProvider.overrideWithValue(
            (_) => const Text('PDF'),
          ),
        ],
      );
      addTearDown(container.dispose);
      if (leftEarly) container.read(checkoutLeftEarlyProvider.notifier).mark(7);
      final router = GoRouter(
        initialLocation: '/return',
        routes: [
          GoRoute(
            path: '/return',
            builder: (context, state) =>
                const PaymentReturnScreen(paymentId: 7),
          ),
          GoRoute(
            path: AppRoutes.pay,
            builder: (context, state) {
              paid.add(state.extra);
              return const Scaffold(body: Text('PAY SCREEN'));
            },
          ),
          GoRoute(
            path: AppRoutes.receipt,
            builder: (context, state) =>
                ReceiptScreen(args: state.extra! as ReceiptArgs),
          ),
        ],
      );
      await tester.pumpWidget(
        UncontrolledProviderScope(
          container: container,
          child: MaterialApp.router(routerConfig: router),
        ),
      );
      await tester.pumpAndSettle();
      return container;
    }

    setUp(() => repository = FakePaymentsRepository());

    testWidgets(
      'leaving checkout early shows Not paid yet with a retry, and keeps '
      'checking',
      (tester) async {
        repository.onStatus = (_) async =>
            demoStatus(status: 'initiated', bookingStatus: 'pending_payment');
        await pumpReturn(tester, leftEarly: true);

        expect(find.text('Not paid yet'), findsOneWidget);
        expect(find.text(kLeftEarlyMessage), findsOneWidget);
        expect(find.text('Confirming payment'), findsNothing);
        expect(repository.statusChecks, greaterThan(1));

        await tester.tap(find.text('Retry payment'));
        await tester.pumpAndSettle();
        expect(find.text('PAY SCREEN'), findsOneWidget);
        expect((paid.single! as PayArgs).bookingId, 41);
      },
    );

    testWidgets('a cancelled or declined payment says why, with a retry', (
      tester,
    ) async {
      repository.onStatus = (_) async => demoStatus(
        status: 'failed',
        bookingStatus: 'pending_payment',
        receiptNumber: null,
      );
      await pumpReturn(tester);

      expect(find.text('Not paid yet'), findsOneWidget);
      expect(find.textContaining('cancelled or declined'), findsOneWidget);
      expect(find.text('Retry payment'), findsOneWidget);
    });

    testWidgets('a timed-out checkout says so', (tester) async {
      repository.onStatus = (_) async => demoStatus(
        status: 'expired',
        bookingStatus: 'pending_payment',
        receiptNumber: null,
      );
      await pumpReturn(tester);

      expect(find.textContaining('timed out'), findsOneWidget);
      expect(find.text('Retry payment'), findsOneWidget);
    });

    testWidgets(
      'success shows the transaction number, the Demo marker and the receipt',
      (tester) async {
        repository
          ..onStatus = ((_) async => demoStatus())
          ..onReceipt = ((_, _) async => receiptFileOf());
        await pumpReturn(tester);

        expect(find.text('Payment received'), findsOneWidget);
        expect(find.text('GC-261206-7Q4K9M2X'), findsOneWidget);
        expect(find.byType(DemoMarker), findsOneWidget);

        await tester.tap(find.text('View e-Receipt'));
        await tester.pumpAndSettle();

        expect(find.text('QSPS-R-261206-000007'), findsOneWidget);
        expect(
          find.text('Transaction number GC-261206-7Q4K9M2X'),
          findsOneWidget,
        );
        expect(find.byType(DemoMarker), findsOneWidget);
      },
    );

    testWidgets('a real payment shows no Demo marker', (tester) async {
      repository.onStatus = (_) async =>
          demoStatus(isSimulated: false, transactionNumber: null);
      await pumpReturn(tester);

      expect(find.text('Payment received'), findsOneWidget);
      expect(find.byType(DemoMarker), findsNothing);
      expect(find.text('Transaction number'), findsNothing);
    });
  });
}
