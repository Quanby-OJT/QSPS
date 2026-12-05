import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/bookings/data/booking_failures.dart';
import 'package:mobile/features/payments/presentation/providers/pay_controller.dart';
import 'package:mobile/features/payments/presentation/providers/payments_providers.dart';
import 'package:mobile/features/payments/presentation/screens/payment_screen.dart';

import 'fakes.dart';

Future<void> pump(
  WidgetTester tester,
  FakePaymentsRepository repository, {
  PayArgs args = const PayArgs(
    bookingId: 41,
    referenceNumber: 'QSPS-261202-7YLJFX',
  ),
}) async {
  tester.view.physicalSize = const Size(800, 2400);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.resetPhysicalSize);
  addTearDown(tester.view.resetDevicePixelRatio);

  await tester.pumpWidget(
    ProviderScope(
      overrides: [paymentsRepositoryProvider.overrideWithValue(repository)],
      child: MaterialApp(home: PaymentScreen(args: args)),
    ),
  );
  await tester.pumpAndSettle();
}

void main() {
  late FakePaymentsRepository repository;

  setUp(() {
    repository = FakePaymentsRepository()
      ..onChannels = ((_) async => channelsOf());
  });

  testWidgets('lists each channel with its convenience fee', (tester) async {
    await pump(tester, repository);

    expect(find.text('Pay online'), findsOneWidget);
    expect(find.text('QSPS-261202-7YLJFX'), findsOneWidget);
    expect(find.text('GCash'), findsOneWidget);
    expect(find.text('+ ₱15.00 convenience fee'), findsOneWidget);
    expect(find.text('Visa / Mastercard'), findsOneWidget);
    expect(find.text('No convenience fee'), findsOneWidget);
  });

  testWidgets('nothing can be paid until a channel is chosen', (tester) async {
    await pump(tester, repository);

    expect(find.text('Choose how to pay'), findsNWidgets(2));
    expect(find.text('Total to pay'), findsNothing);
  });

  testWidgets('choosing a channel shows the total with its fee', (
    tester,
  ) async {
    await pump(tester, repository);

    await tester.tap(find.text('GCash'));
    await tester.pumpAndSettle();

    expect(find.text('Service fees'), findsOneWidget);
    expect(find.text('₱500.00'), findsWidgets);
    expect(find.text('Convenience fee (GCash)'), findsOneWidget);
    expect(find.text('₱15.00'), findsOneWidget);
    expect(find.text('Total to pay'), findsOneWidget);
    // On the GCash tile and in the breakdown.
    expect(find.text('₱515.00'), findsNWidgets(2));
    expect(find.text('Pay ₱515.00'), findsOneWidget);
  });

  testWidgets('another channel changes the total', (tester) async {
    await pump(tester, repository);

    await tester.tap(find.text('GCash'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Visa / Mastercard'));
    await tester.pumpAndSettle();

    expect(find.text('Pay ₱500.00'), findsOneWidget);
    expect(find.text('Pay ₱515.00'), findsNothing);
  });

  testWidgets('says so when no channel is open', (tester) async {
    repository.onChannels = (_) async => channelsOf(channels: const []);
    await pump(tester, repository);

    expect(find.textContaining('not available right now'), findsOneWidget);
    expect(find.textContaining('Pay ₱'), findsNothing);
  });

  testWidgets('a failed lookup shows the reason and offers to retry', (
    tester,
  ) async {
    repository.onChannels = (_) async =>
        throw const BookingFailure('Booking not found', status: 404);
    await pump(tester, repository);

    expect(find.text('Booking not found'), findsOneWidget);
    expect(find.text('Try again'), findsOneWidget);
  });

  testWidgets('retrying asks the server again', (tester) async {
    var asked = 0;
    repository.onChannels = (_) async {
      asked++;
      if (asked == 1) throw const BookingFailure('Booking not found');
      return channelsOf();
    };
    await pump(tester, repository);

    await tester.tap(find.text('Try again'));
    await tester.pumpAndSettle();

    expect(asked, 2);
    expect(find.text('GCash'), findsOneWidget);
  });

  testWidgets('tells the client the provider confirms the payment', (
    tester,
  ) async {
    await pump(tester, repository);
    expect(
      find.textContaining('only after the provider confirms'),
      findsOneWidget,
    );
  });
}
