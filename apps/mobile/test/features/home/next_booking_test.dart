import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/home/data/next_booking.dart';

import 'home_harness.dart';

/// Which visit the Home tab puts first.
void main() {
  final now = DateTime.utc(2026, 12, 6, 2);

  test('nothing booked: no next visit', () {
    expect(nextVisit(const [], now), isNull);
  });

  test('the earliest visit still ahead wins', () {
    final later = paidBooking(id: 1, startsAt: DateTime.utc(2026, 12, 20));
    final sooner = paidBooking(id: 2, startsAt: DateTime.utc(2026, 12, 8));
    expect(nextVisit([later, sooner], now)?.booking.id, 2);
  });

  test('a visit under way still counts until it ends', () {
    final now = DateTime.utc(2026, 12, 8, 0, 30);
    final ongoing = paidBooking(startsAt: DateTime.utc(2026, 12, 8));
    expect(nextVisit([ongoing], now), isNotNull);
  });

  test('past, cancelled, unpaid and no-show visits are skipped', () {
    final future = DateTime.utc(2026, 12, 9);
    expect(
      nextVisit([
        paidBooking(id: 1, startsAt: DateTime.utc(2026, 12, 1)),
        paidBooking(id: 2, status: 'cancelled', startsAt: future),
        paidBooking(id: 3, status: 'pending_payment', startsAt: future),
        paidBooking(id: 4, itemStatus: 'no_show', startsAt: future),
      ], now),
      isNull,
    );
  });

  test('a booking waiting for approval still shows its visit', () {
    final waiting = paidBooking(
      status: 'pending_approval',
      startsAt: DateTime.utc(2026, 12, 9),
    );
    expect(nextVisit([waiting], now)?.booking.status, 'pending_approval');
  });
}
