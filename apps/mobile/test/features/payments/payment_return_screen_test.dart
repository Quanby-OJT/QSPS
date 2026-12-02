import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/navigation/app_router.dart';
import 'package:mobile/features/bookings/data/booking_failures.dart';
import 'package:mobile/features/payments/presentation/providers/payment_progress_controller.dart';
import 'package:mobile/features/payments/presentation/providers/payments_providers.dart';
import 'package:mobile/features/payments/presentation/screens/payment_return_screen.dart';
import 'package:mobile/features/payments/presentation/screens/receipt_screen.dart';

import 'fakes.dart';

Future<void> pump(
  WidgetTester tester,
  FakePaymentsRepository repository, {
  int? paymentId = 7,
}) async {
  tester.view.physicalSize = const Size(800, 2400);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.resetPhysicalSize);
  addTearDown(tester.view.resetDevicePixelRatio);

  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        paymentsRepositoryProvider.overrideWithValue(repository),
        // No real waiting between checks.
        paymentPollDelayProvider.overrideWithValue((_) async {}),
      ],
      child: MaterialApp(home: PaymentReturnScreen(paymentId: paymentId)),
    ),
  );
  await tester.pumpAndSettle();
}

void main() {
  late FakePaymentsRepository repository;

  setUp(() => repository = FakePaymentsRepository());

  testWidgets('shows paid only after the server says succeeded', (
    tester,
  ) async {
    repository.onStatus = (_) async => statusOf(
      status: 'succeeded',
      bookingStatus: 'paid',
      receiptNumber: 'RCP-2026-0007',
    );
    await pump(tester, repository);

    expect(find.text('Payment received'), findsOneWidget);
    expect(
      find.text('Your payment is confirmed and your slot is secured.'),
      findsOneWidget,
    );
    expect(find.text('QSPS-261202-7YLJFX'), findsOneWidget);
    expect(find.text('Amount ₱515.00'), findsOneWidget);
    expect(find.text('RCP-2026-0007'), findsOneWidget);
    expect(find.text('Back to home'), findsOneWidget);
  });

  testWidgets('a payment that is still pending is never shown as paid', (
    tester,
  ) async {
    // Even if the booking looked paid, only the payment's own status counts.
    repository.onStatus = (_) async =>
        statusOf(status: 'pending', bookingStatus: 'paid');
    await pump(tester, repository);

    expect(find.text('Payment received'), findsNothing);
    expect(find.text('Still confirming'), findsOneWidget);
    expect(find.text('Check again'), findsOneWidget);
  });

  testWidgets('waits while the provider has not confirmed, then shows paid', (
    tester,
  ) async {
    var asked = 0;
    repository.onStatus = (_) async {
      asked++;
      return asked < 4
          ? statusOf()
          : statusOf(status: 'succeeded', bookingStatus: 'paid');
    };
    await pump(tester, repository);

    expect(asked, 4);
    expect(find.text('Payment received'), findsOneWidget);
    expect(find.text('Confirming payment'), findsNothing);
  });

  testWidgets('"Check again" asks the server again', (tester) async {
    repository.onStatus = (_) async => statusOf();
    await pump(tester, repository);
    final first = repository.statusChecks;
    expect(find.text('Still confirming'), findsOneWidget);

    repository.onStatus = (_) async =>
        statusOf(status: 'succeeded', bookingStatus: 'paid');
    await tester.tap(find.text('Check again'));
    await tester.pumpAndSettle();

    expect(repository.statusChecks, first + 1);
    expect(find.text('Payment received'), findsOneWidget);
  });

  testWidgets('a payment that did not go through says so and offers a retry', (
    tester,
  ) async {
    repository.onStatus = (_) async => statusOf(status: 'failed');
    await pump(tester, repository);

    expect(find.text('Payment not completed'), findsOneWidget);
    expect(find.text('Pay again'), findsOneWidget);
    expect(find.text('Payment received'), findsNothing);
  });

  testWidgets('a booking that can no longer be paid has no retry', (
    tester,
  ) async {
    repository.onStatus = (_) async =>
        statusOf(status: 'expired', bookingStatus: 'cancelled');
    await pump(tester, repository);

    expect(find.text('Payment not completed'), findsOneWidget);
    expect(find.textContaining('can no longer be paid'), findsOneWidget);
    expect(find.text('Pay again'), findsNothing);
  });

  testWidgets('money that arrived for a closed booking is not "secured"', (
    tester,
  ) async {
    repository.onStatus = (_) async =>
        statusOf(status: 'succeeded', bookingStatus: 'cancelled');
    await pump(tester, repository);

    expect(find.text('Payment received'), findsOneWidget);
    expect(find.textContaining('slot is secured'), findsNothing);
    expect(find.textContaining('review by BOQ staff'), findsOneWidget);
  });

  testWidgets('a refunded payment says it was refunded', (tester) async {
    repository.onStatus = (_) async => statusOf(status: 'refunded');
    await pump(tester, repository);
    expect(find.text('This payment was refunded.'), findsOneWidget);
  });

  testWidgets("someone else's payment answers not found", (tester) async {
    repository.onStatus = (_) async =>
        throw const BookingFailure('Payment not found', status: 404);
    await pump(tester, repository);

    expect(find.text('We could not check your payment.'), findsOneWidget);
    expect(find.text('Payment not found'), findsOneWidget);
    expect(find.text('Try again'), findsOneWidget);
    expect(find.text('Payment received'), findsNothing);
    expect(repository.statusChecks, 1);
  });

  testWidgets('a link with no payment number asks nothing', (tester) async {
    repository.onStatus = (_) async => statusOf();
    await pump(tester, repository, paymentId: null);

    expect(
      find.text('This link is missing its payment number.'),
      findsOneWidget,
    );
    expect(repository.statusChecks, 0);
  });

  testWidgets('a paid payment with a receipt opens the e-Receipt', (
    tester,
  ) async {
    repository.onStatus = (_) async => statusOf(
      status: 'succeeded',
      bookingStatus: 'paid',
      receiptNumber: 'RCP-2026-0007',
    );
    ReceiptArgs? opened;
    final router = GoRouter(
      routes: [
        GoRoute(
          path: '/',
          builder: (context, state) => const PaymentReturnScreen(paymentId: 7),
        ),
        GoRoute(
          path: AppRoutes.receipt,
          builder: (context, state) {
            opened = state.extra as ReceiptArgs;
            return const Scaffold(body: Text('receipt page'));
          },
        ),
      ],
    );
    addTearDown(router.dispose);

    tester.view.physicalSize = const Size(800, 2400);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          paymentsRepositoryProvider.overrideWithValue(repository),
          paymentPollDelayProvider.overrideWithValue((_) async {}),
        ],
        child: MaterialApp.router(routerConfig: router),
      ),
    );
    await tester.pumpAndSettle();

    await tester.tap(find.text('View e-Receipt'));
    await tester.pumpAndSettle();

    expect(find.text('receipt page'), findsOneWidget);
    expect(opened?.paymentId, 7);
    expect(opened?.receiptNumber, 'RCP-2026-0007');
  });

  testWidgets('no receipt number, no receipt button', (tester) async {
    repository.onStatus = (_) async =>
        statusOf(status: 'succeeded', bookingStatus: 'paid');
    await pump(tester, repository);

    expect(find.text('Payment received'), findsOneWidget);
    expect(find.text('View e-Receipt'), findsNothing);
  });

  testWidgets('a pending payment has no receipt button', (tester) async {
    repository.onStatus = (_) async => statusOf();
    await pump(tester, repository);
    expect(find.text('View e-Receipt'), findsNothing);
  });
}
