import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/bookings/data/booking_format.dart';
import 'package:mobile/features/bookings/data/manila_time.dart';
import 'package:mobile/features/bookings/presentation/providers/bookings_providers.dart';
import 'package:mobile/features/bookings/presentation/providers/reschedule_controller.dart';
import 'package:mobile/features/bookings/presentation/widgets/steps/slot_step.dart';
import 'package:mobile/features/bookings/presentation/widgets/wizard_common.dart';
import 'package:mobile/shared/widgets/app_toast.dart';
import 'package:mobile/shared/widgets/app_card.dart';
import 'package:mobile/shared/layout/app_layout.dart';
import 'package:mobile/shared/widgets/app_text.dart';

/// Reschedule one booked item to another open slot for the same Service and
/// location (MOB-2, BKG-5). Closes with the updated Booking when it moved.
class RescheduleScreen extends ConsumerStatefulWidget {
  const RescheduleScreen({super.key, required this.args});

  final RescheduleArgs args;

  @override
  ConsumerState<RescheduleScreen> createState() => _RescheduleScreenState();
}

class _RescheduleScreenState extends ConsumerState<RescheduleScreen> {
  @override
  void initState() {
    super.initState();
    // A provider may not change while the tree is building.
    Future.microtask(() {
      if (mounted) ref.read(rescheduleProvider.notifier).begin(widget.args);
    });
  }

  Future<void> _confirm() async {
    final updated = await ref.read(rescheduleProvider.notifier).confirm();
    if (updated == null || !mounted) return;
    AppToast.show(
      context,
      title: 'Rescheduled',
      message: '${widget.args.item.serviceName} has a new time.',
      type: AppToastType.success,
    );
    context.pop(updated);
  }

  @override
  Widget build(BuildContext context) {
    final state = ref.watch(rescheduleProvider);
    final controller = ref.read(rescheduleProvider.notifier);
    final theme = Theme.of(context);
    final args = state.args;

    return PopScope(
      canPop: !state.submitting,
      child: Scaffold(
        appBar: AppBar(title: const AppText(AppString.reschedule)),
        body: SafeArea(
          child: args == null
              ? const LoadingView(label: 'Loading')
              : SingleChildScrollView(
                  padding: contentPadding(context, vertical: AppSpacing.s24),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      _CurrentSlotCard(args: args),
                      const SizedBox(height: AppSpacing.s16),
                      AppText(
                        AppString.chooseANewDateAndTime,
                        style: theme.textTheme.titleMedium?.copyWith(
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                      const SizedBox(height: 4),
                      Text(
                        context.l10n.onlyOpenTimesAtAreShown(
                          args.item.locationName,
                        ),
                        style: theme.textTheme.bodySmall?.copyWith(
                          color: theme.colorScheme.onSurfaceVariant,
                        ),
                      ),
                      const SizedBox(height: AppSpacing.s8),
                      MonthSwitcher(
                        month: state.month,
                        onPrevious:
                            state.month.compareTo(
                                  manilaMonthOf(DateTime.now()),
                                ) <=
                                0
                            ? null
                            : () => controller.shiftMonthBy(-1),
                        onNext: () => controller.shiftMonthBy(1),
                      ),
                      const SizedBox(height: AppSpacing.s8),
                      _Availability(args: args, state: state),
                      if (state.problem != null) ...[
                        const SizedBox(height: AppSpacing.s16),
                        ProblemBanner(
                          title: 'Your appointment was not moved.',
                          message: state.problem!,
                        ),
                      ],
                      WizardActions(
                        onBack: state.submitting
                            ? null
                            : () => Navigator.of(context).maybePop(),
                        backLabel: 'Cancel',
                        onNext: state.slot == null ? null : _confirm,
                        isLoading: state.submitting,
                        nextLabel: 'Confirm reschedule',
                        needsConnection: true,
                      ),
                    ],
                  ),
                ),
        ),
      ),
    );
  }
}

class _CurrentSlotCard extends StatelessWidget {
  const _CurrentSlotCard({required this.args});

  final RescheduleArgs args;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final item = args.item;
    final limit = args.rescheduleLimit;
    return AppCard(
      padding: const EdgeInsets.all(AppSpacing.s16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            item.serviceName,
            style: theme.textTheme.titleMedium?.copyWith(
              fontWeight: FontWeight.w700,
            ),
          ),
          const SizedBox(height: 4),
          Text(
            context.l10n.now(
              slotDetail(item.locationName, item.startsAt, item.endsAt),
            ),
            style: theme.textTheme.bodyMedium,
          ),
          const SizedBox(height: AppSpacing.s8),
          Text(
            limit == null
                ? context.l10n.reschedulesUsed(item.rescheduleCount)
                : context.l10n.reschedulesUsedOfLimit(
                    item.rescheduleCount,
                    limit,
                  ),
            style: theme.textTheme.bodySmall?.copyWith(
              color: theme.colorScheme.onSurfaceVariant,
            ),
          ),
        ],
      ),
    );
  }
}

class _Availability extends ConsumerWidget {
  const _Availability({required this.args, required this.state});

  final RescheduleArgs args;
  final RescheduleState state;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final controller = ref.read(rescheduleProvider.notifier);
    final query = SlotQuery(
      serviceId: args.item.serviceId,
      locationId: args.item.locationId,
      month: state.month,
    );
    final availability = ref.watch(slotAvailabilityProvider(query));

    return availability.when(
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
                lookup.failure ?? 'The available times could not be loaded.',
            onRetry: () => ref.invalidate(slotAvailabilityProvider(query)),
          );
        }
        // Days before today (Manila) are never offered.
        final today = manilaDateKey(DateTime.now());
        final upcoming = [
          for (final slot in slots)
            if (manilaDateKey(slot.startsAt).compareTo(today) >= 0) slot,
        ];
        return SlotPicker(
          slots: upcoming,
          emptyText:
              'No schedule has been opened for ${monthLabel(state.month)}. '
              'Try another month.',
          selectedId: state.slot?.id,
          currentSlotId: args.item.scheduleSlotId,
          onPick: controller.pickSlot,
        );
      },
    );
  }
}
