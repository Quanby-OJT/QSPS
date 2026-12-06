import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/bookings/data/booking_failures.dart';
import 'package:mobile/features/bookings/data/booking_models.dart';
import 'package:mobile/features/bookings/data/bookings_repository.dart';
import 'package:mobile/features/bookings/presentation/providers/bookings_providers.dart';
import 'package:mobile/features/bookings/presentation/widgets/unpaid_booking_card.dart';

class FakeRepository extends BookingsRepository {
  FakeRepository(this.result) : super(Dio());

  final Future<Booking?> Function() result;

  @override
  Future<Booking?> unpaidBooking() => result();
}

BookingItem item(int id, {int count = 0, String status = 'booked'}) =>
    BookingItem(
      id: id,
      serviceId: id,
      serviceName: 'Service $id',
      locationId: 2,
      locationName: 'Manila',
      scheduleSlotId: id,
      startsAt: DateTime.utc(2030, 3, 4, 0),
      endsAt: DateTime.utc(2030, 3, 4, 2),
      feeCentavos: 50000,
      rescheduleCount: count,
      status: status,
    );

Booking booking({
  int? limit,
  List<BookingItem>? items,
  bool onsite = false,
  bool clientRescheduleEnabled = true,
}) => Booking(
  id: 41,
  referenceNumber: 'BOQ-2026-000041',
  status: 'pending_payment',
  totalCentavos: 100000,
  holdExpiresAt: DateTime.utc(2030, 3, 3, 10),
  payOnsite: onsite,
  rescheduleLimit: limit,
  clientRescheduleEnabled: clientRescheduleEnabled,
  items: items ?? [item(1), item(2)],
);

Future<void> pump(
  WidgetTester tester,
  Future<Booking?> Function() result,
) async {
  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        bookingsRepositoryProvider.overrideWithValue(FakeRepository(result)),
      ],
      child: const MaterialApp(
        home: Scaffold(body: SingleChildScrollView(child: UnpaidBookingCard())),
      ),
    ),
  );
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('shows the reference, the items and the total', (tester) async {
    await pump(tester, () async => booking());

    expect(find.text('Booking awaiting payment'), findsOneWidget);
    expect(find.text('BOQ-2026-000041'), findsOneWidget);
    expect(find.text('Service 1'), findsOneWidget);
    expect(find.text('Service 2'), findsOneWidget);
    expect(find.textContaining('1,000.00'), findsOneWidget);
    expect(find.textContaining('Pay by'), findsOneWidget);
  });

  testWidgets('each booked item can be rescheduled', (tester) async {
    await pump(tester, () async => booking());
    expect(find.text('Reschedule'), findsNWidgets(2));
  });

  testWidgets('an item at its limit has no reschedule button', (tester) async {
    await pump(
      tester,
      () async => booking(limit: 1, items: [item(1, count: 1), item(2)]),
    );
    expect(find.text('Reschedule'), findsOneWidget);
  });

  testWidgets('an item that is not booked has no reschedule button', (
    tester,
  ) async {
    await pump(
      tester,
      () async => booking(items: [item(1, status: 'checked_in')]),
    );
    expect(find.text('Reschedule'), findsNothing);
  });

  // RON-291: booking.client_reschedule_enabled is off.
  testWidgets('no reschedule button when client rescheduling is turned off', (
    tester,
  ) async {
    await pump(tester, () async => booking(clientRescheduleEnabled: false));
    expect(find.text('Service 1'), findsOneWidget);
    expect(find.text('Reschedule'), findsNothing);
  });

  testWidgets('paying at the cashier is stated', (tester) async {
    await pump(tester, () async => booking(onsite: true));
    expect(find.textContaining('pay at the BOQ cashier'), findsOneWidget);
    expect(find.textContaining('Pay by'), findsNothing);
  });

  testWidgets('nothing shows when there is no unpaid booking', (tester) async {
    await pump(tester, () async => null);
    expect(find.text('Booking awaiting payment'), findsNothing);
  });

  testWidgets('a failed check offers to try again', (tester) async {
    await pump(tester, () async => throw const BookingNetworkFailure());
    expect(find.textContaining('Could not check'), findsOneWidget);
    expect(find.text('Try again'), findsOneWidget);
  });
}
