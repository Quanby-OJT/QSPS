import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/network/network_status.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/bookings/data/booking_failures.dart';
import 'package:mobile/features/bookings/data/booking_format.dart';
import 'package:mobile/features/bookings/presentation/providers/bookings_providers.dart';
import 'package:mobile/features/bookings/presentation/widgets/cancel_booking_button.dart';
import 'package:mobile/features/history/presentation/providers/history_providers.dart';
import 'package:mobile/shared/widgets/app_dialog.dart';
import 'package:mobile/shared/widgets/app_text.dart';
import 'package:mobile/shared/widgets/app_toast.dart';

/// RON-299: asks the client to confirm cancelling their paid booking for a
/// refund, showing the amount that is refunded, with an optional reason.
/// Resolves to the reason (empty when none was typed), or null when the
/// client backed out.
Future<String?> confirmCancelAndRefund(
  BuildContext context, {
  required String referenceNumber,
  required int refundCentavos,
}) {
  return AppDialog.confirmWithNote(
    context,
    title: 'Cancel and request a refund?',
    message:
        'Booking $referenceNumber will be cancelled and its slot released. '
        'You will be refunded ${formatPesos(refundCentavos)} once BOQ '
        'approves it. The convenience fee is not refunded.',
    noteLabel: 'Reason (optional)',
    noteFieldKey: const ValueKey('cancel-refund-reason'),
    confirmLabel: 'Cancel and request refund',
    cancelLabel: 'Keep booking',
    destructive: true,
    icon: Icons.currency_exchange_outlined,
  );
}

/// RON-299: "Cancel and request refund" for a paid booking the rule allows.
/// Confirms first, then cancels and files the refund in one request, and
/// reloads the screens that show the booking. Styled like
/// [CancelBookingButton].
class CancelAndRefundButton extends ConsumerStatefulWidget {
  const CancelAndRefundButton({
    super.key,
    required this.bookingId,
    required this.referenceNumber,
    required this.refundCentavos,
  });

  final int bookingId;
  final String referenceNumber;
  final int refundCentavos;

  @override
  ConsumerState<CancelAndRefundButton> createState() =>
      _CancelAndRefundButtonState();
}

class _CancelAndRefundButtonState extends ConsumerState<CancelAndRefundButton> {
  bool _busy = false;

  void _reload() {
    ref
      ..invalidate(unpaidBookingProvider)
      ..invalidate(myBookingsProvider)
      ..invalidate(bookingDetailProvider(widget.bookingId));
  }

  Future<void> _cancel() async {
    final reason = await confirmCancelAndRefund(
      context,
      referenceNumber: widget.referenceNumber,
      refundCentavos: widget.refundCentavos,
    );
    if (reason == null || !mounted) return;
    setState(() => _busy = true);
    try {
      await ref
          .read(bookingsRepositoryProvider)
          .cancelAndRequestRefund(widget.bookingId, reason: reason);
      _reload();
      if (mounted) {
        AppToast.success(
          context,
          'Booking ${widget.referenceNumber} was cancelled and your refund '
          'request was sent to BOQ. You can make a new booking now.',
          title: 'Refund requested',
        );
      }
    } on BookingNetworkFailure {
      if (mounted) AppToast.error(context, kCancelConnectionLostMessage);
    } on BookingFailure catch (failure) {
      // A refusal (too close to the appointment, checked in, already asked):
      // the server's sentence says what to do. Reload to show the real state.
      _reload();
      if (mounted) AppToast.error(context, failure.message);
    } catch (error) {
      if (mounted) AppToast.errorFrom(context, error);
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
            : const Icon(Icons.currency_exchange_outlined),
        label: const AppText(AppString.cancelAndRequestRefund),
      ),
    );
  }
}
