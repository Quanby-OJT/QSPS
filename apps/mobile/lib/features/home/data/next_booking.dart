import 'package:mobile/features/bookings/data/booking_models.dart';
import 'package:mobile/features/history/data/history_models.dart';

/// The visit the Home tab puts first: one Service of one booking.
typedef NextVisit = ({BookingSummary booking, BookingItem item});

/// Booking statuses whose visits are still ahead of the client. A booking
/// waiting for payment has its own card on Home, so it is not repeated here.
const _upcomingBookingStatuses = {'paid', 'pending_approval'};

/// Item statuses that mean the visit will not happen.
const _closedItemStatuses = {'no_show', 'rejected'};

/// The earliest visit that has not ended yet, or null when there is none.
NextVisit? nextVisit(List<BookingSummary> bookings, DateTime now) {
  NextVisit? best;
  for (final booking in bookings) {
    if (!_upcomingBookingStatuses.contains(booking.status)) continue;
    for (final item in booking.items) {
      if (_closedItemStatuses.contains(item.status)) continue;
      if (!item.endsAt.isAfter(now)) continue;
      if (best == null || item.startsAt.isBefore(best.item.startsAt)) {
        best = (booking: booking, item: item);
      }
    }
  }
  return best;
}
