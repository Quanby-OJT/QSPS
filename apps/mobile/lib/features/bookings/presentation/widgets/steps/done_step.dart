import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/bookings/data/booking_failures.dart';
import 'package:mobile/features/bookings/data/booking_format.dart';
import 'package:mobile/features/bookings/data/booking_models.dart';
import 'package:mobile/features/bookings/presentation/providers/booking_wizard_controller.dart';
import 'package:mobile/features/bookings/presentation/providers/bookings_providers.dart';
import 'package:mobile/features/bookings/presentation/widgets/reschedule_launcher.dart';
import 'package:mobile/features/bookings/presentation/widgets/wizard_common.dart';
import 'package:mobile/features/history/presentation/widgets/booking_qr_card.dart';
import 'package:mobile/features/payments/presentation/widgets/pay_launcher.dart';
import 'package:mobile/shared/widgets/app_button.dart';
import 'package:mobile/shared/widgets/app_card.dart';
import 'package:mobile/shared/widgets/app_dialog.dart';
import 'package:mobile/shared/widgets/app_motion.dart';
import 'package:mobile/shared/widgets/app_toast.dart';
import 'package:mobile/shared/widgets/status_chip.dart';
import 'package:mobile/shared/widgets/app_text.dart';

/// The confirmation: the Reference Number and its QR code, what was booked
/// with the total, and what to do next (pay online, or pay at the cashier).
class DoneStep extends ConsumerStatefulWidget {
  const DoneStep({super.key});

  @override
  ConsumerState<DoneStep> createState() => _DoneStepState();
}

class _DoneStepState extends ConsumerState<DoneStep> {
  bool _choosingCashier = false;

  Future<void> _reschedule(Booking booking, BookingItem item) async {
    final updated = await openReschedule(context, booking, item);
    if (updated != null) {
      ref.read(bookingWizardProvider.notifier).replaceBooking(updated);
    }
  }

  Future<void> _payAtCashier(Booking booking) async {
    final ok = await AppDialog.confirm(
      context,
      title: 'Pay at the BOQ cashier?',
      message:
          'You will pay ${formatPesos(booking.totalCentavos)} at the cashier '
          'when you arrive. Arrive early: an unpaid booking is cancelled '
          'shortly before its slot starts.',
      confirmLabel: 'Pay at the cashier',
      cancelLabel: 'Not now',
      icon: Icons.storefront_outlined,
    );
    if (!ok || !mounted) return;
    setState(() => _choosingCashier = true);
    try {
      final updated = await ref
          .read(bookingsRepositoryProvider)
          .payOnsite(booking.id);
      ref.read(bookingWizardProvider.notifier).replaceBooking(updated);
      ref.invalidate(unpaidBookingProvider);
      if (mounted) {
        AppToast.success(
          context,
          'Bring your Reference Number and pay at the cashier.',
          title: 'Paying at the cashier',
        );
      }
    } on BookingFailure catch (failure) {
      if (mounted) AppToast.error(context, failure.message);
    } finally {
      if (mounted) setState(() => _choosingCashier = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final booking = ref.watch(bookingWizardProvider).booking;
    final theme = Theme.of(context);
    if (booking == null) return const SizedBox.shrink();

    final lines = [
      for (final item in booking.items)
        FeeLine(
          serviceName: item.serviceName,
          detail: slotDetail(item.locationName, item.startsAt, item.endsAt),
          feeCentavos: item.feeCentavos,
        ),
    ];
    final plural = booking.items.length > 1;
    final needsPayment = booking.totalCentavos > 0 && booking.isPendingPayment;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Semantics(
          header: true,
          liveRegion: true,
          child: Row(
            children: [
              const SuccessCheck(size: AppSizes.iconMedium),
              const SizedBox(width: AppSpacing.s8),
              Expanded(
                child: Text(
                  plural ? 'Your slots are reserved' : 'Your slot is reserved',
                  style: theme.textTheme.titleLarge?.copyWith(
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: AppSpacing.s16),
        BookingQrCard(
          referenceNumber: booking.referenceNumber,
          status: booking.status,
        ),
        const SizedBox(height: AppSpacing.s12),
        Center(
          child: StatusChip(
            label: booking.payOnsite
                ? 'Pay at the cashier'
                : needsPayment
                ? 'Waiting for payment'
                : 'Reserved',
            tone: needsPayment ? StatusTone.waiting : StatusTone.good,
          ),
        ),
        const SizedBox(height: AppSpacing.s16),
        AppCard(
          padding: const EdgeInsets.all(AppSpacing.s16),
          child: BookingFeeLines(
            key: const ValueKey('done-fee-lines'),
            lines: lines,
            totalCentavos: booking.totalCentavos,
          ),
        ),
        const SizedBox(height: AppSpacing.s16),
        _NextSteps(booking: booking),
        const SizedBox(height: AppSpacing.s16),
        for (final item in booking.items)
          if (booking.canReschedule(item))
            Padding(
              padding: const EdgeInsets.only(bottom: AppSpacing.s8),
              child: OutlinedButton.icon(
                onPressed: () => _reschedule(booking, item),
                style: OutlinedButton.styleFrom(
                  minimumSize: const Size.fromHeight(AppSizes.minTapTarget),
                ),
                icon: const Icon(Icons.edit_calendar_outlined),
                label: Text(context.l10n.reschedule2(item.serviceName)),
              ),
            ),
        const SizedBox(height: AppSpacing.s16),
        if (needsPayment && !booking.payOnsite) ...[
          AppButton(
            onPressed: () => openPayment(context, booking),
            icon: Icons.payments_outlined,
            child: const AppText(AppString.payNow),
          ),
          const SizedBox(height: AppSpacing.s12),
          AppButton(
            isSecondary: true,
            isLoading: _choosingCashier,
            onPressed: () => _payAtCashier(booking),
            icon: Icons.storefront_outlined,
            child: const AppText(AppString.payAtTheBoqCashier),
          ),
          const SizedBox(height: AppSpacing.s12),
        ],
        AppButton(
          onPressed: () => context.pop(),
          isSecondary: needsPayment && !booking.payOnsite,
          child: const AppText(AppString.done),
        ),
      ],
    );
  }
}

/// What happens next, as a short numbered list.
class _NextSteps extends StatelessWidget {
  const _NextSteps({required this.booking});

  final Booking booking;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final due = booking.holdExpiresAt;
    final total = formatPesos(booking.totalCentavos);
    final location = booking.items.isEmpty
        ? 'the Bureau'
        : booking.items.first.locationName;
    final steps = <String>[
      if (booking.totalCentavos > 0 && booking.payOnsite)
        'Pay $total at the BOQ cashier when you arrive. Arrive early: an '
            'unpaid booking is cancelled shortly before its slot starts.'
      else if (booking.totalCentavos > 0 && due != null)
        'Pay $total by ${deadlineLabel(due)}, online now or at the BOQ '
            'cashier, or the slot is released.'
      else if (booking.totalCentavos > 0)
        'Pay $total online now or at the BOQ cashier.',
      'Arrive at $location a little before your time and show the QR code '
          'or the Reference Number.',
      'Find this booking any time under Bookings.',
    ];
    return AppCard(
      padding: const EdgeInsets.all(AppSpacing.s16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          AppText(
            AppString.nextSteps,
            style: theme.textTheme.titleMedium?.copyWith(
              fontWeight: FontWeight.w700,
            ),
          ),
          const SizedBox(height: AppSpacing.s8),
          for (var i = 0; i < steps.length; i++)
            Padding(
              padding: const EdgeInsets.only(bottom: AppSpacing.s8),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  SizedBox(
                    width: AppSpacing.s24,
                    child: Text(
                      '${i + 1}.',
                      style: theme.textTheme.bodyMedium?.copyWith(
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ),
                  Expanded(
                    child: Text(steps[i], style: theme.textTheme.bodyMedium),
                  ),
                ],
              ),
            ),
        ],
      ),
    );
  }
}
