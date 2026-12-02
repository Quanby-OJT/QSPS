import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/bookings/data/booking_models.dart';
import 'package:mobile/features/bookings/data/bookings_repository.dart';
import 'package:mobile/features/bookings/presentation/providers/bookings_providers.dart';
import 'package:mobile/features/bookings/presentation/widgets/unpaid_booking_card.dart';

class FakeBookings extends BookingsRepository {
  FakeBookings(this.booking) : super(Dio());

  final Booking booking;

  @override
  Future<Booking?> unpaidBooking() async => booking;
}

Booking booking({int total = 50000}) => Booking(
  id: 41,
  referenceNumber: 'BOQ-2026-000041',
  status: 'pending_payment',
  totalCentavos: total,
  holdExpiresAt: DateTime.utc(2030, 3, 3, 10),
  payOnsite: false,
  items: [
    BookingItem(
      id: 1,
      serviceId: 1,
      serviceName: 'Physical Examination',
      locationId: 2,
      locationName: 'Manila',
      scheduleSlotId: 1,
      startsAt: DateTime.utc(2030, 3, 4, 0),
      endsAt: DateTime.utc(2030, 3, 4, 2),
      feeCentavos: total,
      rescheduleCount: 0,
      status: 'booked',
    ),
  ],
);

Future<void> pump(WidgetTester tester, Booking value) async {
  tester.view.physicalSize = const Size(800, 2400);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.resetPhysicalSize);
  addTearDown(tester.view.resetDevicePixelRatio);

  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        bookingsRepositoryProvider.overrideWithValue(FakeBookings(value)),
      ],
      child: const MaterialApp(
        home: Scaffold(body: SingleChildScrollView(child: UnpaidBookingCard())),
      ),
    ),
  );
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('offers to pay online, and no longer says "coming soon"', (
    tester,
  ) async {
    await pump(tester, booking());

    expect(find.text('Pay online'), findsOneWidget);
    expect(find.textContaining('coming soon'), findsNothing);
  });

  testWidgets('a booking with nothing to pay has no pay button', (
    tester,
  ) async {
    await pump(tester, booking(total: 0));
    expect(find.text('Pay online'), findsNothing);
  });
}
