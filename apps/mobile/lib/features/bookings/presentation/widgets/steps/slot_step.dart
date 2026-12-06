import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/bookings/data/booking_models.dart';
import 'package:mobile/features/bookings/data/manila_time.dart';
import 'package:mobile/features/bookings/data/slot_grouping.dart';
import 'package:mobile/features/bookings/presentation/providers/booking_wizard_controller.dart';
import 'package:mobile/features/bookings/presentation/providers/bookings_providers.dart';
import 'package:mobile/features/bookings/presentation/widgets/wizard_common.dart';
import 'package:mobile/features/expedite/expedite_routes.dart';
import 'package:mobile/shared/widgets/app_states.dart';
import 'package:mobile/shared/widgets/app_text.dart';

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
        AppText(
          AppString.chooseADateAndTime,
          style: theme.textTheme.titleLarge?.copyWith(
            fontWeight: FontWeight.w700,
          ),
        ),
        const SizedBox(height: 4),
        Text(
          context.l10n.forAt(service.name, location.name),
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
        AppText(
          AppString.timesArePhilippineTime,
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
              onNextMonth: () => controller.shiftMonthBy(1),
            );
          },
        ),
        // No time that works: ask BOQ to fit the client in instead.
        Align(
          alignment: Alignment.centerLeft,
          child: TextButton.icon(
            onPressed: () => context.push(ExpediteRoutes.requests),
            style: TextButton.styleFrom(
              minimumSize: const Size(0, AppSizes.minTapTarget),
            ),
            icon: const Icon(Icons.bolt_outlined, size: AppSizes.iconSmall),
            label: const AppText(AppString.noTimeThatWorksRequestAn),
          ),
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

/// Why a slot cannot be picked, or null when it can.
enum SlotState { open, current, full, closed }

/// What a slot is to the client: open (with places left), the item's
/// current slot (when rescheduling), full, or closed (disabled, blocked or
/// already started).
SlotState slotStateOf(SlotAvailability slot, {int? currentSlotId}) {
  if (slot.id == currentSlotId) return SlotState.current;
  if (slot.isAvailable) return SlotState.open;
  return slot.remainingCapacity <= 0 ? SlotState.full : SlotState.closed;
}

/// The month's slots, a card per day with a tile per time. Full and closed
/// slots look different from open ones (greyed out, struck through, with an
/// icon and a word) and cannot be picked.
class SlotPicker extends StatelessWidget {
  const SlotPicker({
    super.key,
    required this.slots,
    required this.emptyText,
    required this.selectedId,
    required this.onPick,
    this.currentSlotId,
    this.onNextMonth,
  });

  final List<SlotAvailability> slots;
  final String emptyText;
  final int? selectedId;
  final ValueChanged<SlotAvailability> onPick;

  /// The slot the item has now, when rescheduling. It is shown but not offered.
  final int? currentSlotId;

  /// Offered when the month has no schedule.
  final VoidCallback? onNextMonth;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final byDate = groupSlotsByDate(slots);
    if (byDate.isEmpty) {
      return EmptyState(
        icon: Icons.event_busy_outlined,
        title: 'No times this month',
        message: emptyText,
        actionLabel: onNextMonth == null ? null : 'Show next month',
        onAction: onNextMonth,
      );
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        AppText(
          AppString.greyedOutTimesAreFullOr,
          style: theme.textTheme.bodySmall?.copyWith(
            color: theme.colorScheme.onSurfaceVariant,
          ),
        ),
        const SizedBox(height: AppSpacing.s12),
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
                  Row(
                    children: [
                      Expanded(
                        child: Text(
                          dateLabel(entry.key),
                          style: theme.textTheme.bodyMedium?.copyWith(
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                      ),
                      if (!entry.value.any((slot) => slot.isAvailable))
                        AppText(
                          AppString.fullyBooked,
                          style: theme.textTheme.bodySmall?.copyWith(
                            color: theme.colorScheme.onSurfaceVariant,
                          ),
                        ),
                    ],
                  ),
                  const SizedBox(height: AppSpacing.s8),
                  Wrap(
                    spacing: AppSpacing.s8,
                    runSpacing: AppSpacing.s8,
                    children: [
                      for (final slot in entry.value)
                        SlotTile(
                          key: ValueKey('slot-${slot.id}'),
                          slot: slot,
                          state: slotStateOf(
                            slot,
                            currentSlotId: currentSlotId,
                          ),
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

/// One time on the slot picker.
class SlotTile extends StatelessWidget {
  const SlotTile({
    super.key,
    required this.slot,
    required this.state,
    required this.selected,
    required this.onPick,
  });

  final SlotAvailability slot;
  final SlotState state;
  final bool selected;
  final ValueChanged<SlotAvailability> onPick;

  bool get canPick => state == SlotState.open;

  String get statusText => switch (state) {
    SlotState.current => 'Current slot',
    SlotState.full => 'Full',
    SlotState.closed => 'Closed',
    SlotState.open =>
      '${slot.remainingCapacity} '
          '${slot.remainingCapacity == 1 ? 'place' : 'places'} left',
  };

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final time = slotTimeRange(slot.startsAt, slot.endsAt);

    final Color background;
    final Color foreground;
    final Color border;
    if (selected) {
      background = scheme.primary;
      foreground = scheme.onPrimary;
      border = scheme.primary;
    } else if (canPick) {
      background = scheme.surface;
      foreground = scheme.onSurface;
      border = scheme.primary.withValues(alpha: 0.6);
    } else {
      background = scheme.surfaceContainerHighest;
      foreground = scheme.onSurfaceVariant;
      border = scheme.outlineVariant;
    }

    final IconData? icon = switch (state) {
      SlotState.full => Icons.block,
      SlotState.closed => Icons.lock_outline,
      SlotState.current => Icons.event_available_outlined,
      SlotState.open => selected ? Icons.check_circle : null,
    };

    final tile = Container(
      constraints: const BoxConstraints(minHeight: AppSizes.minTapTarget),
      padding: const EdgeInsets.symmetric(
        horizontal: AppSpacing.s12,
        vertical: AppSpacing.s8,
      ),
      decoration: BoxDecoration(
        color: background,
        borderRadius: AppRadii.smallRadius,
        border: Border.all(color: border, width: selected ? 2 : 1),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (icon != null) ...[
            Icon(icon, size: AppSizes.iconSmall, color: foreground),
            const SizedBox(width: AppSpacing.s8),
          ],
          Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                time,
                style: theme.textTheme.bodyMedium?.copyWith(
                  color: foreground,
                  fontWeight: FontWeight.w600,
                  decoration: canPick || state == SlotState.current
                      ? null
                      : TextDecoration.lineThrough,
                ),
              ),
              Text(
                statusText,
                style: theme.textTheme.bodySmall?.copyWith(color: foreground),
              ),
            ],
          ),
        ],
      ),
    );

    return Semantics(
      button: canPick,
      enabled: canPick,
      selected: selected,
      label: canPick
          ? '$time, $statusText'
          : '$time, $statusText, cannot be picked',
      excludeSemantics: true,
      child: canPick
          ? Material(
              color: Colors.transparent,
              child: InkWell(
                borderRadius: AppRadii.smallRadius,
                onTap: () => onPick(slot),
                child: tile,
              ),
            )
          : tile,
    );
  }
}
