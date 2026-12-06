import 'package:flutter/widgets.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/navigation/app_router.dart';
import 'package:mobile/core/widgets/offline_banner.dart';
import 'package:mobile/features/bookings/data/booking_models.dart';
import 'package:mobile/features/bookings/presentation/providers/reschedule_controller.dart';

/// Opens the reschedule screen for one item. Resolves to the updated Booking
/// when the item was moved, or null when the client backed out. Offline, it
/// says rescheduling needs a connection and resolves to null (R023).
Future<Booking?> openReschedule(
  BuildContext context,
  Booking booking,
  BookingItem item,
) async {
  if (!ensureOnline(context)) return null;
  return await context.push<Booking>(
    AppRoutes.reschedule,
    extra: RescheduleArgs(
      bookingId: booking.id,
      item: item,
      rescheduleLimit: booking.rescheduleLimit,
    ),
  );
}
