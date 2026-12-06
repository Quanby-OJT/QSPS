import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/widgets/offline_banner.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/bookings/data/booking_format.dart';
import 'package:mobile/features/bookings/data/booking_models.dart';
import 'package:mobile/features/bookings/presentation/providers/bookings_providers.dart';
import 'package:mobile/features/bookings/presentation/widgets/cancel_booking_button.dart';
import 'package:mobile/features/bookings/presentation/widgets/reschedule_launcher.dart';
import 'package:mobile/features/payments/presentation/widgets/pay_launcher.dart';
import 'package:mobile/shared/widgets/app_button.dart';
import 'package:mobile/shared/widgets/app_card.dart';
import 'package:mobile/shared/widgets/app_states.dart';
import 'package:mobile/shared/layout/app_layout.dart';
import 'package:mobile/shared/widgets/app_text.dart';

/// The client's booking awaiting payment, on the Home tab, with a way to move
/// each of its items to another time. Nothing is shown when there is none.
class UnpaidBookingCard extends ConsumerWidget {
  const UnpaidBookingCard({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final unpaid = ref.watch(unpaidBookingProvider);

    // A failed check shows an inline error with Try again
    // instead of the card silently disappearing.
    Widget failed() => Padding(
      padding: const EdgeInsets.only(bottom: AppSpacing.s12),
      child: ErrorState(
        compact: true,
        message: 'Could not check for a booking awaiting payment.',
        onRetry: () => ref.invalidate(unpaidBookingProvider),
      ),
    );

    return unpaid.when(
      // Quiet while it loads: most users have no unpaid booking, so a big
      // placeholder would only flash and vanish. A slim line marks the spot.
      loading: () => Padding(
        padding: const EdgeInsets.only(bottom: AppSpacing.s12),
        child: Semantics(
          label: 'Checking for a booking awaiting payment',
          child: const SkeletonCard(lines: 1, showChip: false),
        ),
      ),
      error: (_, _) => failed(),
      data: (lookup) {
        if (lookup.failed) return failed();
        final booking = lookup.data;
        if (booking == null) return const SizedBox.shrink();
        return Padding(
          padding: const EdgeInsets.only(bottom: AppSpacing.s12),
          child: _UnpaidDetails(
            booking: booking,
            onRefresh: () => ref.invalidate(unpaidBookingProvider),
          ),
        );
      },
    );
  }
}

class _UnpaidDetails extends StatelessWidget {
  const _UnpaidDetails({required this.booking, required this.onRefresh});

  final Booking booking;
  final VoidCallback onRefresh;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final deadline = booking.holdExpiresAt;

    return AppCard(
      padding: const EdgeInsets.all(AppSpacing.s16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: AppText(
                  AppString.bookingAwaitingPayment,
                  style: theme.textTheme.titleMedium?.copyWith(
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ),
              IconButton(
                tooltip: 'Refresh',
                onPressed: onRefresh,
                icon: const Icon(Icons.refresh),
              ),
            ],
          ),
          AppText(
            AppString.referenceNumber,
            style: theme.textTheme.bodySmall?.copyWith(
              color: theme.colorScheme.onSurfaceVariant,
            ),
          ),
          MinTapHeight(
            child: SelectableText(
              booking.referenceNumber,
              style: theme.textTheme.titleLarge?.copyWith(
                fontWeight: FontWeight.w700,
                letterSpacing: 0.5,
              ),
            ),
          ),
          const Divider(height: AppSpacing.s24),
          for (final item in booking.items)
            Padding(
              padding: const EdgeInsets.only(bottom: AppSpacing.s12),
              child: _ItemRow(booking: booking, item: item),
            ),
          Text(
            context.l10n.total2(formatPesos(booking.totalCentavos)),
            style: theme.textTheme.bodyLarge?.copyWith(
              fontWeight: FontWeight.w700,
            ),
          ),
          const SizedBox(height: AppSpacing.s8),
          if (booking.payOnsite)
            AppText(
              AppString.youChoseToPayAtThe,
              style: theme.textTheme.bodyMedium,
            )
          else if (deadline != null)
            Text(
              context.l10n.payByOrTheBookingIs(deadlineLabel(deadline)),
              style: theme.textTheme.bodyMedium,
            ),
          if (booking.totalCentavos > 0) ...[
            const SizedBox(height: AppSpacing.s12),
            AppButton(
              onPressed: () => openPayment(context, booking),
              child: const AppText(AppString.payOnline),
            ),
          ],
          if (booking.isPendingPayment) ...[
            const SizedBox(height: AppSpacing.s4),
            CancelBookingButton(
              bookingId: booking.id,
              referenceNumber: booking.referenceNumber,
            ),
          ],
          const OfflineActionNote(),
        ],
      ),
    );
  }
}

class _ItemRow extends StatelessWidget {
  const _ItemRow({required this.booking, required this.item});

  final Booking booking;
  final BookingItem item;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final times = item.rescheduleCount == 1 ? 'time' : 'times';
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                item.serviceName,
                style: theme.textTheme.bodyLarge?.copyWith(
                  fontWeight: FontWeight.w600,
                ),
              ),
              const SizedBox(height: 2),
              Text(
                slotDetail(item.locationName, item.startsAt, item.endsAt),
                style: theme.textTheme.bodySmall?.copyWith(
                  color: theme.colorScheme.onSurfaceVariant,
                ),
              ),
              Text(
                context.l10n.rescheduled(item.rescheduleCount, times),
                style: theme.textTheme.bodySmall?.copyWith(
                  color: theme.colorScheme.onSurfaceVariant,
                ),
              ),
            ],
          ),
        ),
        if (booking.canReschedule(item))
          Padding(
            padding: const EdgeInsets.only(left: AppSpacing.s8),
            child: OutlinedButton(
              onPressed: () => openReschedule(context, booking, item),
              child: const AppText(AppString.reschedule),
            ),
          ),
      ],
    );
  }
}
