import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/bookings/data/booking_format.dart';
import 'package:mobile/features/bookings/data/booking_models.dart';
import 'package:mobile/features/bookings/presentation/providers/booking_wizard_controller.dart';
import 'package:mobile/features/bookings/presentation/widgets/reschedule_launcher.dart';
import 'package:mobile/features/payments/presentation/widgets/pay_launcher.dart';
import 'package:mobile/features/bookings/presentation/widgets/wizard_common.dart';
import 'package:mobile/shared/widgets/app_button.dart';
import 'package:mobile/shared/widgets/app_card.dart';

/// The confirmation: the Reference Number, what was booked, and the deadline.
class DoneStep extends ConsumerWidget {
  const DoneStep({super.key});

  Future<void> _reschedule(
    BuildContext context,
    WidgetRef ref,
    Booking booking,
    BookingItem item,
  ) async {
    final updated = await openReschedule(context, booking, item);
    if (updated != null) {
      ref.read(bookingWizardProvider.notifier).replaceBooking(updated);
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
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
    final deadline = booking.holdExpiresAt;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            Icon(Icons.check_circle, color: theme.colorScheme.primary),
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
        const SizedBox(height: AppSpacing.s16),
        AppCard(
          padding: const EdgeInsets.all(AppSpacing.s16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                'Reference Number',
                style: theme.textTheme.bodySmall?.copyWith(
                  color: theme.colorScheme.onSurfaceVariant,
                ),
              ),
              const SizedBox(height: 2),
              SelectableText(
                booking.referenceNumber,
                style: theme.textTheme.headlineSmall?.copyWith(
                  fontWeight: FontWeight.w700,
                  letterSpacing: 0.5,
                ),
              ),
              const SizedBox(height: AppSpacing.s8),
              const Chip(label: Text('Pending payment')),
              const Divider(height: AppSpacing.s24),
              BookingFeeLines(
                lines: lines,
                totalCentavos: booking.totalCentavos,
              ),
              if (deadline != null) ...[
                const SizedBox(height: AppSpacing.s16),
                Text(
                  'Pay by ${deadlineLabel(deadline)} to keep '
                  '${plural ? 'these slots' : 'this slot'}.',
                  style: theme.textTheme.bodyMedium?.copyWith(
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ],
            ],
          ),
        ),
        const SizedBox(height: AppSpacing.s16),
        for (final item in booking.items)
          if (booking.canReschedule(item))
            Padding(
              padding: const EdgeInsets.only(bottom: AppSpacing.s8),
              child: OutlinedButton.icon(
                onPressed: () => _reschedule(context, ref, booking, item),
                icon: const Icon(Icons.edit_calendar_outlined),
                label: Text('Reschedule ${item.serviceName}'),
              ),
            ),
        const SizedBox(height: AppSpacing.s8),
        Text(
          'Keep your Reference Number. You will need it when you pay and when '
          'you arrive.',
          style: theme.textTheme.bodyMedium?.copyWith(
            color: theme.colorScheme.onSurfaceVariant,
          ),
        ),
        const SizedBox(height: AppSpacing.s24),
        if (booking.totalCentavos > 0) ...[
          AppButton(
            onPressed: () => openPayment(context, booking),
            child: const Text('Pay online'),
          ),
          const SizedBox(height: AppSpacing.s12),
        ],
        AppButton(
          onPressed: () => context.pop(),
          isSecondary: booking.totalCentavos > 0,
          child: const Text('Done'),
        ),
      ],
    );
  }
}
