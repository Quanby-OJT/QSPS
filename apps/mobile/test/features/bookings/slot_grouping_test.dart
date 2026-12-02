import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/bookings/data/booking_models.dart';
import 'package:mobile/features/bookings/data/slot_grouping.dart';

SlotAvailability slot(int id, DateTime startsAt) => SlotAvailability(
  id: id,
  startsAt: startsAt,
  endsAt: startsAt.add(const Duration(hours: 2)),
  remainingCapacity: 1,
  isAvailable: true,
);

void main() {
  test('slots are grouped by Manila day, in time order', () {
    final grouped = groupSlotsByDate([
      slot(3, DateTime.utc(2026, 12, 3, 0)),
      slot(2, DateTime.utc(2026, 12, 2, 5)),
      slot(1, DateTime.utc(2026, 12, 2, 0)),
    ]);

    expect(grouped.keys.toList(), ['2026-12-02', '2026-12-03']);
    expect(grouped['2026-12-02']!.map((s) => s.id), [1, 2]);
    expect(grouped['2026-12-03']!.map((s) => s.id), [3]);
  });

  test('a slot after 4 PM UTC belongs to the next Manila day', () {
    final grouped = groupSlotsByDate([slot(1, DateTime.utc(2026, 12, 2, 17))]);
    expect(grouped.keys.single, '2026-12-03');
  });

  test('no slots, no days', () {
    expect(groupSlotsByDate([]), isEmpty);
  });
}
