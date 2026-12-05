import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/bookings/data/booking_format.dart';
import 'package:mobile/features/bookings/data/booking_models.dart';
import 'package:mobile/features/bookings/presentation/providers/booking_wizard_controller.dart';
import 'package:mobile/features/bookings/presentation/providers/bookings_providers.dart';
import 'package:mobile/features/bookings/presentation/widgets/wizard_common.dart';
import 'package:mobile/shared/widgets/app_states.dart';

/// Step 1: which Service to book.
class ServiceStep extends ConsumerWidget {
  const ServiceStep({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final state = ref.watch(bookingWizardProvider);
    final controller = ref.read(bookingWizardProvider.notifier);
    final services = ref.watch(availableServicesProvider);
    final theme = Theme.of(context);

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          state.cart.isEmpty ? 'Choose a service' : 'Choose another service',
          style: theme.textTheme.titleLarge?.copyWith(
            fontWeight: FontWeight.w700,
          ),
        ),
        const SizedBox(height: AppSpacing.s16),
        services.when(
          loading: () => const StepSkeleton(label: 'Loading services'),
          error: (_, _) => LoadFailedView(
            message: 'The services could not be loaded.',
            onRetry: () => ref.invalidate(availableServicesProvider),
          ),
          data: (lookup) {
            final list = lookup.data;
            if (lookup.failed || list == null) {
              return LoadFailedView(
                message: lookup.failure ?? 'The services could not be loaded.',
                onRetry: () => ref.invalidate(availableServicesProvider),
              );
            }
            if (list.isEmpty) {
              return EmptyState(
                icon: Icons.medical_services_outlined,
                title: 'No services yet',
                message: 'No services can be booked yet.',
                actionLabel: 'Check again',
                onAction: () => ref.invalidate(availableServicesProvider),
              );
            }
            return SearchableChoices<BookableService>(
              items: list,
              searchLabel: 'Search services',
              noMatchText: 'No service matches your search.',
              matches: (service, query) =>
                  service.name.toLowerCase().contains(query) ||
                  service.categoryName.toLowerCase().contains(query),
              itemBuilder: (context, service) {
                final added = state.cart.any(
                  (item) => item.serviceId == service.id,
                );
                return ChoiceTile(
                  title: service.name,
                  subtitle: added
                      ? 'Already in this booking'
                      : [
                          if (service.categoryName.isNotEmpty)
                            service.categoryName,
                          'Fee ${formatPesos(service.feeCentavos)}',
                        ].join(' · '),
                  selected: state.pickedService?.id == service.id,
                  onTap: added ? null : () => controller.pickService(service),
                );
              },
            );
          },
        ),
        WizardActions(
          onBack: state.cart.isEmpty ? null : controller.stepBack,
          backLabel: 'Back to your services',
          onNext: state.pickedService == null
              ? null
              : () => controller.goTo(WizardStep.location),
          nextLabel: 'Continue',
        ),
      ],
    );
  }
}
