import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/features/bookings/data/booking_failures.dart';
import 'package:mobile/features/bookings/data/booking_models.dart';
import 'package:mobile/features/bookings/presentation/providers/bookings_providers.dart';
import 'package:mobile/features/history/presentation/providers/history_providers.dart';
import 'package:mobile/core/network/network_status.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/shared/widgets/app_dialog.dart';
import 'package:mobile/shared/widgets/app_toast.dart';
import 'package:mobile/shared/widgets/app_text.dart';

/// Text shown when the cancel request got no answer. The booking may or may
/// not be cancelled, so the client is asked to check before trying again.
const String kCancelConnectionLostMessage =
    'The connection was lost. Pull down to refresh and check whether the '
    'booking was cancelled before trying again.';

/// Asks the client to confirm, then cancels their booking that is waiting for
/// payment. Resolves to the cancelled Booking, or null when the client backed
/// out or the server refused.
///
/// On success the Home card, My Transactions and the booking's own page are
/// reloaded, so each shows Cancelled and a new booking can be made at once.
Future<Booking?> confirmAndCancelBooking(
  BuildContext context,
  WidgetRef ref, {
  required int bookingId,
  required String referenceNumber,
}) async {
  if (!await confirmCancelBooking(context, referenceNumber)) return null;
  if (!context.mounted) return null;
  return cancelBookingNow(
    context,
    ref,
    bookingId: bookingId,
    referenceNumber: referenceNumber,
  );
}

/// The confirmation dialog. True only when the client chose to cancel.
Future<bool> confirmCancelBooking(
  BuildContext context,
  String referenceNumber,
) {
  return AppDialog.confirm(
    context,
    title: 'Cancel this booking?',
    message:
        'Booking $referenceNumber will be cancelled and its slot released '
        'for other clients. This cannot be undone. You can make a new '
        'booking right after.',
    confirmLabel: 'Cancel booking',
    cancelLabel: 'Keep booking',
    destructive: true,
    icon: Icons.event_busy_outlined,
  );
}

/// Sends the cancellation (already confirmed), reloads the screens that show
/// the booking and tells the client how it went.
Future<Booking?> cancelBookingNow(
  BuildContext context,
  WidgetRef ref, {
  required int bookingId,
  required String referenceNumber,
}) async {
  try {
    final cancelled = await ref
        .read(bookingsRepositoryProvider)
        .cancelBooking(bookingId);
    ref
      ..invalidate(unpaidBookingProvider)
      ..invalidate(myBookingsProvider)
      ..invalidate(bookingDetailProvider(bookingId));
    if (context.mounted) {
      AppToast.success(
        context,
        'Booking $referenceNumber was cancelled and its slot released. '
        'You can make a new booking now.',
        title: 'Booking cancelled',
      );
    }
    return cancelled;
  } on BookingNetworkFailure {
    if (context.mounted) {
      AppToast.error(context, kCancelConnectionLostMessage);
    }
  } on BookingFailure catch (failure) {
    // A refusal (already paid, a payment still processing): the server's own
    // sentence says what to do. Reload so the screen shows the real state.
    ref
      ..invalidate(unpaidBookingProvider)
      ..invalidate(bookingDetailProvider(bookingId));
    if (context.mounted) AppToast.error(context, failure.message);
  } catch (error) {
    if (context.mounted) AppToast.errorFrom(context, error);
  }
  return null;
}

/// A quiet red-outlined "Cancel booking" button for a booking that is waiting
/// for payment. Show it only for `pending_payment`: a paid booking can be
/// rescheduled but not cancelled from the app.
class CancelBookingButton extends ConsumerStatefulWidget {
  const CancelBookingButton({
    super.key,
    required this.bookingId,
    required this.referenceNumber,
    this.onCancelled,
  });

  final int bookingId;
  final String referenceNumber;

  /// Called after the server confirmed the cancellation.
  final ValueChanged<Booking>? onCancelled;

  @override
  ConsumerState<CancelBookingButton> createState() =>
      _CancelBookingButtonState();
}

class _CancelBookingButtonState extends ConsumerState<CancelBookingButton> {
  bool _busy = false;

  Future<void> _cancel() async {
    if (!await confirmCancelBooking(context, widget.referenceNumber)) return;
    if (!mounted) return;
    setState(() => _busy = true);
    try {
      final cancelled = await cancelBookingNow(
        context,
        ref,
        bookingId: widget.bookingId,
        referenceNumber: widget.referenceNumber,
      );
      if (cancelled != null) widget.onCancelled?.call(cancelled);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    // Read-only offline (R023): cancelling needs the server.
    final offline = ref.watch(isOfflineProvider);
    return SizedBox(
      width: double.infinity,
      child: TextButton.icon(
        onPressed: _busy || offline ? null : _cancel,
        style: TextButton.styleFrom(
          foregroundColor: scheme.error,
          minimumSize: const Size.fromHeight(AppSizes.minTapTarget),
        ),
        icon: _busy
            ? const SizedBox.square(
                dimension: AppSizes.iconSmall,
                child: CircularProgressIndicator(strokeWidth: 2),
              )
            : const Icon(Icons.event_busy_outlined),
        label: const AppText(AppString.cancelBooking),
      ),
    );
  }
}
