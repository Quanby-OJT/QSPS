import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/navigation/app_router.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/bookings/data/booking_format.dart';
import 'package:mobile/features/bookings/data/manila_time.dart';
import 'package:mobile/features/bookings/presentation/widgets/wizard_common.dart';
import 'package:mobile/features/history/data/history_labels.dart';
import 'package:mobile/features/history/data/history_models.dart';
import 'package:mobile/features/history/presentation/providers/history_providers.dart';
import 'package:mobile/features/history/presentation/widgets/history_widgets.dart';
import 'package:mobile/shared/widgets/app_button.dart';
import 'package:mobile/shared/widgets/app_card.dart';

/// "My Transactions": every booking the client has made, newest first.
class TransactionsScreen extends ConsumerWidget {
  const TransactionsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final bookings = ref.watch(myBookingsProvider);

    Future<void> refresh() async {
      ref.invalidate(myBookingsProvider);
      await ref.read(myBookingsProvider.future);
    }

    Widget failed(String message) => RefreshableList(
      onRefresh: refresh,
      children: [
        LoadFailedView(
          message: message,
          onRetry: () => ref.invalidate(myBookingsProvider),
        ),
      ],
    );

    return Scaffold(
      appBar: AppBar(title: const Text('My Transactions')),
      body: SafeArea(
        child: bookings.when(
          loading: () => const LoadingView(label: 'Loading your bookings'),
          error: (_, _) => failed('Something went wrong. Please try again.'),
          data: (lookup) {
            final result = lookup.data;
            if (result == null) {
              return failed(
                lookup.failure ?? 'Something went wrong. Please try again.',
              );
            }
            final items = result.value;
            return RefreshableList(
              onRefresh: refresh,
              children: [
                if (result.fromCache) ...[
                  SavedCopyNotice(savedAt: result.cachedAt!),
                  const SizedBox(height: AppSpacing.s12),
                ],
                if (items.isEmpty)
                  const _EmptyHistory()
                else
                  for (final booking in items)
                    Padding(
                      padding: const EdgeInsets.only(bottom: AppSpacing.s12),
                      child: _BookingRow(booking: booking),
                    ),
              ],
            );
          },
        ),
      ),
    );
  }
}

class _EmptyHistory extends StatelessWidget {
  const _EmptyHistory();

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Padding(
      padding: const EdgeInsets.only(top: AppSpacing.s32),
      child: Column(
        children: [
          Icon(
            Icons.receipt_long_outlined,
            size: 48,
            color: theme.colorScheme.onSurfaceVariant,
          ),
          const SizedBox(height: AppSpacing.s12),
          Text(
            'No bookings yet',
            style: theme.textTheme.titleMedium?.copyWith(
              fontWeight: FontWeight.w700,
            ),
          ),
          const SizedBox(height: AppSpacing.s8),
          Text(
            'When you book a service, it appears here with its QR code and '
            'e-Receipt.',
            textAlign: TextAlign.center,
            style: theme.textTheme.bodyMedium,
          ),
          const SizedBox(height: AppSpacing.s16),
          AppButton(
            onPressed: () => context.push(AppRoutes.book),
            child: const Text('Book a service'),
          ),
        ],
      ),
    );
  }
}

class _BookingRow extends StatelessWidget {
  const _BookingRow({required this.booking});

  final BookingSummary booking;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final muted = theme.textTheme.bodySmall?.copyWith(
      color: theme.colorScheme.onSurfaceVariant,
    );
    final first = booking.items.isEmpty ? null : booking.items.first;
    return AppCard(
      onTap: () => context.push(AppRoutes.transaction(booking.id)),
      padding: const EdgeInsets.all(AppSpacing.s16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: Text(
                  booking.referenceNumber,
                  style: theme.textTheme.titleMedium?.copyWith(
                    fontWeight: FontWeight.w700,
                    letterSpacing: 0.3,
                  ),
                ),
              ),
              const SizedBox(width: AppSpacing.s8),
              StatusChip(
                label: bookingStatusLabel(booking.status),
                tone: bookingTone(booking.status),
              ),
            ],
          ),
          const SizedBox(height: AppSpacing.s8),
          Text(
            servicesSummary(booking.items),
            style: theme.textTheme.bodyLarge,
          ),
          if (first != null)
            Text(
              '${first.locationName} · ${dateLabel(manilaDateKey(first.startsAt))}',
              style: muted,
            ),
          const SizedBox(height: AppSpacing.s8),
          Row(
            children: [
              Expanded(
                child: Text(
                  booking.isLegacy ? 'From the previous system' : '',
                  style: muted,
                ),
              ),
              Text(
                formatPesos(booking.totalCentavos),
                style: theme.textTheme.bodyLarge?.copyWith(
                  fontWeight: FontWeight.w700,
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}
