import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/bookings/data/booking_models.dart';
import 'package:mobile/features/bookings/data/manila_time.dart';
import 'package:mobile/features/bookings/data/slot_grouping.dart';
import 'package:mobile/features/bookings/presentation/providers/booking_wizard_controller.dart';
import 'package:mobile/features/bookings/presentation/providers/bookings_providers.dart';
import 'package:mobile/features/bookings/presentation/widgets/wizard_common.dart';

/// Step 3: which date and time.
class SlotStep extends ConsumerWidget {
  const SlotStep({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final state = ref.watch(bookingWizardProvider);
    final controller = ref.read(bookingWizardProvider.notifier);
    final theme = Theme.of(context);
    final service = state.pickedService;
    final location = state.pickedLocation;
    if (service == null || location == null) return const SizedBox.shrink();

    final query = SlotQuery(
      serviceId: service.id,
      locationId: location.id,
      month: state.month,
    );
    final availability = ref.watch(slotAvailabilityProvider(query));
    final onCurrentMonth =
        state.month.compareTo(manilaMonthOf(DateTime.now())) <= 0;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          'Choose a date and time',
          style: theme.textTheme.titleLarge?.copyWith(
            fontWeight: FontWeight.w700,
          ),
        ),
        const SizedBox(height: 4),
        Text(
          'For ${service.name} at ${location.name}',
          style: theme.textTheme.bodyMedium?.copyWith(
            color: theme.colorScheme.onSurfaceVariant,
          ),
        ),
        const SizedBox(height: AppSpacing.s12),
        MonthSwitcher(
          month: state.month,
          onPrevious: onCurrentMonth ? null : () => controller.shiftMonthBy(-1),
          onNext: () => controller.shiftMonthBy(1),
        ),
        const SizedBox(height: 4),
        Text(
          'Times are Philippine time.',
          style: theme.textTheme.bodySmall?.copyWith(
            color: theme.colorScheme.onSurfaceVariant,
          ),
        ),
        const SizedBox(height: AppSpacing.s16),
        availability.when(
          loading: () =>
              const StepSkeleton(label: 'Loading available times', count: 4),
          error: (_, _) => LoadFailedView(
            message: 'The available times could not be loaded.',
            onRetry: () => ref.invalidate(slotAvailabilityProvider(query)),
          ),
          data: (lookup) {
            final slots = lookup.data;
            if (lookup.failed || slots == null) {
              return LoadFailedView(
                message:
                    lookup.failure ??
                    'The available times could not be loaded.',
                onRetry: () => ref.invalidate(slotAvailabilityProvider(query)),
              );
            }
            return SlotPicker(
              slots: slots,
              emptyText:
                  'No schedule has been opened for ${monthLabel(state.month)}. '
                  'Try another month.',
              selectedId: state.slot?.id,
              onPick: controller.pickSlot,
            );
          },
        ),
        WizardActions(
          onBack: controller.stepBack,
          backLabel: state.editingCartItem ? 'Back to your services' : 'Back',
          onNext: state.slot == null ? null : controller.addToCart,
          nextLabel: state.editingCartItem ? 'Save new time' : 'Add to booking',
        ),
      ],
    );
  }
}

/// "< December 2026 >" with arrows to change month.
class MonthSwitcher extends StatelessWidget {
  const MonthSwitcher({
    super.key,
    required this.month,
    required this.onPrevious,
    required this.onNext,
  });

  final String month;

  /// Null when there is no earlier month to show.
  final VoidCallback? onPrevious;
  final VoidCallback? onNext;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Row(
      children: [
        IconButton(
          tooltip: 'Previous month',
          onPressed: onPrevious,
          icon: const Icon(Icons.chevron_left),
        ),
        Expanded(
          child: Semantics(
            liveRegion: true,
            child: Text(
              monthLabel(month),
              textAlign: TextAlign.center,
              style: theme.textTheme.titleMedium?.copyWith(
                fontWeight: FontWeight.w600,
              ),
            ),
          ),
        ),
        IconButton(
          tooltip: 'Next month',
          onPressed: onNext,
          icon: const Icon(Icons.chevron_right),
        ),
      ],
    );
  }
}

/// The month's slots, a card per day with a chip per time. A full or closed
/// slot cannot be picked.
class SlotPicker extends StatelessWidget {
  const SlotPicker({
    super.key,
    required this.slots,
    required this.emptyText,
    required this.selectedId,
    required this.onPick,
    this.currentSlotId,
  });

  final List<SlotAvailability> slots;
  final String emptyText;
  final int? selectedId;
  final ValueChanged<SlotAvailability> onPick;

  /// The slot the item has now, when rescheduling. It is shown but not offered.
  final int? currentSlotId;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final byDate = groupSlotsByDate(slots);
    if (byDate.isEmpty) return Text(emptyText);

    return Column(
      children: [
        for (final entry in byDate.entries)
          Padding(
            padding: const EdgeInsets.only(bottom: AppSpacing.s12),
            child: Container(
              width: double.infinity,
              padding: const EdgeInsets.all(AppSpacing.s12),
              decoration: BoxDecoration(
                color: theme.colorScheme.surfaceContainerLow,
                borderRadius: AppRadii.mediumRadius,
                border: Border.all(color: theme.colorScheme.outlineVariant),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    dateLabel(entry.key),
                    style: theme.textTheme.bodyMedium?.copyWith(
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                  const SizedBox(height: AppSpacing.s8),
                  Wrap(
                    spacing: AppSpacing.s8,
                    runSpacing: AppSpacing.s8,
                    children: [
                      for (final slot in entry.value)
                        _SlotChip(
                          slot: slot,
                          isCurrent: slot.id == currentSlotId,
                          selected: slot.id == selectedId,
                          onPick: onPick,
                        ),
                    ],
                  ),
                ],
              ),
            ),
          ),
      ],
    );
  }
}

class _SlotChip extends StatelessWidget {
  const _SlotChip({
    required this.slot,
    required this.isCurrent,
    required this.selected,
    required this.onPick,
  });

  final SlotAvailability slot;
  final bool isCurrent;
  final bool selected;
  final ValueChanged<SlotAvailability> onPick;

  String get _status {
    if (isCurrent) return 'Current slot';
    if (slot.isAvailable) {
      final left = slot.remainingCapacity;
      return '$left ${left == 1 ? 'place' : 'places'} left';
    }
    return slot.remainingCapacity == 0 ? 'Full' : 'Unavailable';
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final canPick = slot.isAvailable && !isCurrent;
    return ChoiceChip(
      selected: selected,
      onSelected: canPick ? (_) => onPick(slot) : null,
      label: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(
            slotTimeRange(slot.startsAt, slot.endsAt),
            style: theme.textTheme.bodyMedium?.copyWith(
              fontWeight: FontWeight.w600,
            ),
          ),
          Text(_status, style: theme.textTheme.bodySmall),
        ],
      ),
    );
  }
}
