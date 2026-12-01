import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/bookings/data/booking_format.dart';
import 'package:mobile/features/bookings/data/manila_time.dart';

void main() {
  group('Manila clock', () {
    test('a late UTC evening is already the next day in Manila', () {
      final instant = DateTime.utc(2026, 12, 1, 16, 0);
      expect(manilaDateKey(instant), '2026-12-02');
      expect(manilaMonthOf(instant), '2026-12');
    });

    test('the month changes with the Manila date, not the UTC one', () {
      final instant = DateTime.utc(2026, 12, 31, 17, 0);
      expect(manilaDateKey(instant), '2027-01-01');
      expect(manilaMonthOf(instant), '2027-01');
    });

    test('times read on a 12-hour clock', () {
      expect(manilaTime(DateTime.utc(2026, 12, 1, 0, 0)), '8:00 AM');
      expect(manilaTime(DateTime.utc(2026, 12, 1, 4, 30)), '12:30 PM');
      expect(manilaTime(DateTime.utc(2026, 12, 1, 16, 0)), '12:00 AM');
      expect(manilaTime(DateTime.utc(2026, 12, 1, 10, 5)), '6:05 PM');
    });

    test('a slot window joins both times', () {
      final range = slotTimeRange(
        DateTime.utc(2026, 12, 1, 0, 0),
        DateTime.utc(2026, 12, 1, 2, 0),
      );
      expect(range, '8:00 AM – 10:00 AM');
    });
  });

  group('months and dates', () {
    test('shiftMonth crosses the year', () {
      expect(shiftMonth('2026-12', 1), '2027-01');
      expect(shiftMonth('2026-01', -1), '2025-12');
      expect(shiftMonth('2026-05', 0), '2026-05');
      expect(shiftMonth('2026-11', 14), '2028-01');
    });

    test('labels', () {
      expect(monthLabel('2026-12'), 'December 2026');
      expect(dateLabel('2026-12-02'), 'Wednesday, December 2, 2026');
    });
  });

  group('formatting', () {
    test('formatPesos groups thousands and keeps the centavos', () {
      expect(formatPesos(0), '₱0.00');
      expect(formatPesos(50000), '₱500.00');
      expect(formatPesos(123456), '₱1,234.56');
      expect(formatPesos(100000000), '₱1,000,000.00');
      expect(formatPesos(5), '₱0.05');
    });

    test('slotDetail names the place, the day and the time', () {
      final detail = slotDetail(
        'Manila',
        DateTime.utc(2026, 12, 1, 0, 0),
        DateTime.utc(2026, 12, 1, 2, 0),
      );
      expect(
        detail,
        'Manila · Tuesday, December 1, 2026 · '
        '8:00 AM – 10:00 AM',
      );
    });

    test('deadlineLabel is the Manila time and day', () {
      expect(
        deadlineLabel(DateTime.utc(2026, 12, 1, 10, 0)),
        '6:00 PM on Tuesday, December 1, 2026',
      );
    });
  });
}
