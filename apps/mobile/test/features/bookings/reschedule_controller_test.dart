import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/bookings/data/booking_failures.dart';
import 'package:mobile/features/bookings/data/booking_models.dart';
import 'package:mobile/features/bookings/data/bookings_repository.dart';
import 'package:mobile/features/bookings/presentation/providers/bookings_providers.dart';
import 'package:mobile/features/bookings/presentation/providers/reschedule_controller.dart';

class FakeRepository extends BookingsRepository {
  FakeRepository() : super(Dio());

  final List<Map<String, Object?>> calls = [];
  Future<Booking> Function()? onReschedule;

  @override
  Future<Booking> rescheduleItem({
    required int bookingId,
    required int bookingItemId,
    required int scheduleSlotId,
    required String idempotencyKey,
  }) {
    calls.add({
      'bookingId': bookingId,
      'itemId': bookingItemId,
      'slotId': scheduleSlotId,
      'key': idempotencyKey,
    });
    return onReschedule!();
  }
}

BookingItem item({DateTime? startsAt, int count = 0}) => BookingItem(
  id: 5,
  serviceId: 3,
  serviceName: 'Physical Examination',
  locationId: 2,
  locationName: 'Manila',
  scheduleSlotId: 10,
  startsAt: startsAt ?? DateTime.utc(2030, 3, 4, 0),
  endsAt: (startsAt ?? DateTime.utc(2030, 3, 4, 0)).add(
    const Duration(hours: 2),
  ),
  feeCentavos: 50000,
  rescheduleCount: count,
  status: 'booked',
);

Booking movedBooking() => Booking(
  id: 41,
  referenceNumber: 'BOQ-2026-000041',
  status: 'pending_payment',
  totalCentavos: 50000,
  holdExpiresAt: null,
  payOnsite: false,
  items: [item(startsAt: DateTime.utc(2030, 3, 9, 0), count: 1)],
);

SlotAvailability slot(int id) => SlotAvailability(
  id: id,
  startsAt: DateTime.utc(2030, 3, 9, 0),
  endsAt: DateTime.utc(2030, 3, 9, 2),
  remainingCapacity: 2,
  isAvailable: true,
);

void main() {
  late FakeRepository repository;
  late ProviderContainer container;

  RescheduleController controller() =>
      container.read(rescheduleProvider.notifier);
  RescheduleState state() => container.read(rescheduleProvider);

  setUp(() {
    repository = FakeRepository();
    container = ProviderContainer(
      overrides: [bookingsRepositoryProvider.overrideWithValue(repository)],
    );
    container.listen(rescheduleProvider, (_, _) {});
    controller().begin(
      RescheduleArgs(bookingId: 41, item: item(), rescheduleLimit: 2),
    );
  });

  tearDown(() => container.dispose());

  test('it starts on the month the item is in', () {
    expect(state().month, '2030-03');
    expect(state().args?.item.id, 5);
    expect(state().slot, isNull);
  });

  test('an item whose month has passed starts on this month', () {
    controller().begin(
      RescheduleArgs(
        bookingId: 41,
        item: item(startsAt: DateTime.utc(2020, 1, 1)),
      ),
    );
    expect(state().month.compareTo('2026-12'), greaterThanOrEqualTo(0));
  });

  test('nothing is sent until a slot is picked', () async {
    repository.onReschedule = () async => movedBooking();
    expect(await controller().confirm(), isNull);
    expect(repository.calls, isEmpty);
  });

  test('moves the item and returns the updated booking', () async {
    repository.onReschedule = () async => movedBooking();
    controller().pickSlot(slot(77));

    final updated = await controller().confirm();

    expect(updated?.items.single.rescheduleCount, 1);
    expect(repository.calls.single['bookingId'], 41);
    expect(repository.calls.single['itemId'], 5);
    expect(repository.calls.single['slotId'], 77);
    expect(state().submitting, isFalse);
    expect(state().problem, isNull);
  });

  test(
    'a lost connection keeps the key, so a retry cannot move it twice',
    () async {
      controller().pickSlot(slot(77));
      final key = state().idempotencyKey;
      repository.onReschedule = () async => throw const BookingNetworkFailure();

      expect(await controller().confirm(), isNull);
      expect(state().problem, contains('connection was lost'));
      expect(state().idempotencyKey, key);
      expect(state().slot?.id, 77, reason: 'the pick is kept for the retry');

      repository.onReschedule = () async => movedBooking();
      expect(await controller().confirm(), isNotNull);
      expect(repository.calls.map((call) => call['key']), [key, key]);
    },
  );

  test('a refusal shows the server text and gets a new key', () async {
    controller().pickSlot(slot(77));
    final key = state().idempotencyKey;
    repository.onReschedule = () async => throw const BookingFailure(
      'This item has reached the maximum of 2 reschedules',
      status: 409,
    );

    expect(await controller().confirm(), isNull);

    expect(
      state().problem,
      'This item has reached the maximum of 2 reschedules',
    );
    expect(state().idempotencyKey, isNot(key));
  });

  test('a full slot clears the pick', () async {
    controller().pickSlot(slot(77));
    repository.onReschedule = () async => throw const BookingSlotFailure(
      'The chosen schedule slot is full',
      status: 409,
      scheduleSlotId: 77,
    );

    await controller().confirm();

    expect(state().problem, 'The chosen schedule slot is full');
    expect(state().slot, isNull);
  });

  test('picking another slot changes the key and clears the message', () async {
    controller().pickSlot(slot(77));
    final key = state().idempotencyKey;
    repository.onReschedule = () async => throw const BookingFailure('No');
    await controller().confirm();

    controller().pickSlot(slot(78));

    expect(state().idempotencyKey, isNot(key));
    expect(state().problem, isNull);
  });

  test('a second tap while moving is ignored', () async {
    controller().pickSlot(slot(77));
    repository.onReschedule = () async {
      await Future<void>.delayed(const Duration(milliseconds: 20));
      return movedBooking();
    };

    final first = controller().confirm();
    final second = await controller().confirm();
    await first;

    expect(second, isNull);
    expect(repository.calls.length, 1);
  });

  test('earlier months are never offered', () {
    controller().begin(
      RescheduleArgs(
        bookingId: 41,
        item: item(startsAt: DateTime.utc(2020, 1, 1)),
      ),
    );
    final before = state().month;
    controller().shiftMonthBy(-1);
    expect(state().month, before);
  });
}
