import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/bookings/data/booking_models.dart';
import 'package:mobile/features/bookings/presentation/providers/booking_wizard_controller.dart';
import 'package:mobile/features/bookings/presentation/providers/bookings_providers.dart';
import 'package:mobile/features/bookings/presentation/widgets/wizard_common.dart';
import 'package:mobile/shared/widgets/app_states.dart';
import 'package:mobile/shared/widgets/app_text.dart';

/// Step 2: which Bureau location.
class LocationStep extends ConsumerWidget {
  const LocationStep({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final state = ref.watch(bookingWizardProvider);
    final controller = ref.read(bookingWizardProvider.notifier);
    final locations = ref.watch(availableLocationsProvider);
    final theme = Theme.of(context);
    final service = state.pickedService;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        AppText(
          AppString.chooseALocation,
          style: theme.textTheme.titleLarge?.copyWith(
            fontWeight: FontWeight.w700,
          ),
        ),
        if (service != null) ...[
          const SizedBox(height: 4),
          Text(
            context.l10n.forService(service.name),
            style: theme.textTheme.bodyMedium?.copyWith(
              color: theme.colorScheme.onSurfaceVariant,
            ),
          ),
        ],
        const SizedBox(height: AppSpacing.s16),
        locations.when(
          loading: () => const StepSkeleton(label: 'Loading locations'),
          error: (_, _) => LoadFailedView(
            message: 'The locations could not be loaded.',
            onRetry: () => ref.invalidate(availableLocationsProvider),
          ),
          data: (lookup) {
            final list = lookup.data;
            if (lookup.failed || list == null) {
              return LoadFailedView(
                message: lookup.failure ?? 'The locations could not be loaded.',
                onRetry: () => ref.invalidate(availableLocationsProvider),
              );
            }
            if (list.isEmpty) {
              return EmptyState(
                icon: Icons.location_off_outlined,
                title: 'No locations yet',
                message: 'No locations are open for booking yet.',
                actionLabel: 'Check again',
                onAction: () => ref.invalidate(availableLocationsProvider),
              );
            }
            return SearchableChoices<BookableLocation>(
              items: list,
              searchLabel: 'Search locations',
              noMatchText: 'No location matches your search.',
              matches: (location, query) =>
                  location.name.toLowerCase().contains(query) ||
                  location.address.toLowerCase().contains(query),
              itemBuilder: (context, location) => ChoiceTile(
                title: location.name,
                subtitle: location.address,
                selected: state.pickedLocation?.id == location.id,
                onTap: () => controller.pickLocation(location),
              ),
            );
          },
        ),
        WizardActions(
          onBack: controller.stepBack,
          onNext: state.pickedLocation == null
              ? null
              : () => controller.goTo(WizardStep.slot),
          nextLabel: 'Continue',
        ),
      ],
    );
  }
}
