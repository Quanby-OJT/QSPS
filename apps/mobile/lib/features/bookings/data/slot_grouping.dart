import 'package:mobile/features/bookings/data/booking_models.dart';
import 'package:mobile/features/bookings/data/manila_time.dart';

/// Slots grouped by the Manila date they start on, each day's slots in start
/// order, and the days in date order.
Map<String, List<SlotAvailability>> groupSlotsByDate(
  List<SlotAvailability> slots,
) {
  final ordered = [...slots]..sort((a, b) => a.startsAt.compareTo(b.startsAt));
  final byDate = <String, List<SlotAvailability>>{};
  for (final slot in ordered) {
    byDate.putIfAbsent(manilaDateKey(slot.startsAt), () => []).add(slot);
  }
  return byDate;
}
