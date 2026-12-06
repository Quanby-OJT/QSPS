import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/bookings/data/booking_cart.dart';
import 'package:mobile/features/bookings/data/booking_format.dart';
import 'package:mobile/features/bookings/data/booking_models.dart';
import 'package:mobile/features/bookings/presentation/providers/booking_wizard_controller.dart';
import 'package:mobile/features/bookings/presentation/widgets/wizard_common.dart';
import 'package:mobile/shared/widgets/app_card.dart';
import 'package:mobile/shared/widgets/app_text.dart';

/// Step 6: every fee, the written policies, and the one confirm.
class ReviewStep extends ConsumerWidget {
  const ReviewStep({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final state = ref.watch(bookingWizardProvider);
    final controller = ref.read(bookingWizardProvider.notifier);
    final theme = Theme.of(context);
    final cart = state.cart;

    final lines = [
      for (final item in cart)
        if (item.slot != null)
          FeeLine(
            serviceName: item.serviceName,
            detail: slotDetail(
              item.locationName,
              item.slot!.startsAt,
              item.slot!.endsAt,
            ),
            feeCentavos: item.feeCentavos,
          ),
    ];

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        AppText(
          AppString.reviewYourBooking,
          style: theme.textTheme.titleLarge?.copyWith(
            fontWeight: FontWeight.w700,
          ),
        ),
        const SizedBox(height: AppSpacing.s16),
        _SectionHeader(
          title: 'Services and times',
          editLabel: 'Edit services',
          onEdit: state.submitting
              ? null
              : () => controller.goTo(WizardStep.cart),
        ),
        AppCard(
          padding: const EdgeInsets.all(AppSpacing.s16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              BookingFeeLines(
                key: const ValueKey('review-fee-lines'),
                lines: lines,
                totalCentavos: cartTotalCentavos(cart),
              ),
              const SizedBox(height: AppSpacing.s8),
              Text(
                kReviewFeeNote,
                style: theme.textTheme.bodySmall?.copyWith(
                  color: theme.colorScheme.onSurfaceVariant,
                ),
              ),
            ],
          ),
        ),
        if (state.itemsWithForms.isNotEmpty) ...[
          const SizedBox(height: AppSpacing.s16),
          _SectionHeader(
            title: 'Your answers',
            editLabel: 'Edit answers',
            onEdit: state.submitting
                ? null
                : () => controller.goTo(WizardStep.questions),
          ),
          AppCard(
            padding: const EdgeInsets.all(AppSpacing.s16),
            child: Text(
              context.l10n.answeredFor(
                state.itemsWithForms.map((e) => e.item.serviceName).join(', '),
              ),
              style: theme.textTheme.bodyMedium,
            ),
          ),
        ],
        const SizedBox(height: AppSpacing.s16),
        _Policies(state: state),
        const SizedBox(height: AppSpacing.s16),
        AppText(
          AppString.confirmingReservesEverySlotAboveTogether,
          style: theme.textTheme.bodyMedium?.copyWith(
            color: theme.colorScheme.onSurfaceVariant,
          ),
        ),
        if (state.policiesPhase == LoadPhase.ready &&
            state.missingAcceptances.isNotEmpty) ...[
          const SizedBox(height: AppSpacing.s12),
          Text(
            state.missingAcceptances.length == 1
                ? 'Tick the booking term above to confirm.'
                : 'Tick each booking term above to confirm.',
            style: theme.textTheme.bodyMedium?.copyWith(
              fontWeight: FontWeight.w600,
            ),
          ),
        ],
        if (state.reviewProblem != null) ...[
          const SizedBox(height: AppSpacing.s16),
          ProblemBanner(
            title:
                state.reviewProblemTitle ??
                'Your booking is not confirmed yet.',
            message: state.reviewProblem!,
          ),
        ],
        WizardActions(
          onBack: state.submitting ? null : controller.stepBack,
          onNext: state.canConfirm ? () => controller.confirm() : null,
          isLoading: state.submitting,
          nextLabel: 'Confirm booking',
          needsConnection: true,
        ),
      ],
    );
  }
}

/// Shown under the review total: the online convenience fee depends on the
/// payment channel, so it is added on the payment screen and on the
/// e-Receipt, never guessed here.
const String kReviewFeeNote =
    'This is the total of the service fees. If you pay online, the channel '
    'you choose may add a convenience fee, shown before you pay.';

/// A section title with an edit link on the right.
class _SectionHeader extends StatelessWidget {
  const _SectionHeader({
    required this.title,
    required this.editLabel,
    required this.onEdit,
  });

  final String title;
  final String editLabel;
  final VoidCallback? onEdit;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Padding(
      padding: const EdgeInsets.only(bottom: AppSpacing.s4),
      child: Row(
        children: [
          Expanded(
            child: Text(
              title,
              style: theme.textTheme.titleMedium?.copyWith(
                fontWeight: FontWeight.w700,
              ),
            ),
          ),
          TextButton.icon(
            onPressed: onEdit,
            style: TextButton.styleFrom(
              minimumSize: const Size(0, AppSizes.minTapTarget),
            ),
            icon: const Icon(Icons.edit_outlined, size: AppSizes.iconSmall),
            label: Text(editLabel),
          ),
        ],
      ),
    );
  }
}

class _Policies extends ConsumerWidget {
  const _Policies({required this.state});

  final BookingWizardState state;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final controller = ref.read(bookingWizardProvider.notifier);
    final theme = Theme.of(context);

    if (state.policiesPhase == LoadPhase.failed) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const ProblemBanner(
            title: 'Could not load the booking terms.',
            message: 'You can confirm once they have loaded.',
          ),
          const SizedBox(height: AppSpacing.s8),
          OutlinedButton(
            onPressed: controller.retryPolicies,
            child: const AppText(AppString.tryAgain),
          ),
        ],
      );
    }
    if (state.policiesPhase != LoadPhase.ready) {
      return const LoadingView(label: 'Loading booking terms');
    }
    if (state.policies.isEmpty) return const SizedBox.shrink();

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        AppText(
          AppString.bookingTerms,
          style: theme.textTheme.titleMedium?.copyWith(
            fontWeight: FontWeight.w700,
          ),
        ),
        const SizedBox(height: AppSpacing.s8),
        for (final policy in state.policies)
          _PolicyCard(
            policy: policy,
            accepted: state.acceptedPolicyIds.contains(policy.id),
            onAcceptedChanged: (value) =>
                controller.setPolicyAccepted(policy.id, value),
          ),
      ],
    );
  }
}

class _PolicyCard extends StatelessWidget {
  const _PolicyCard({
    required this.policy,
    required this.accepted,
    required this.onAcceptedChanged,
  });

  final PolicySummary policy;
  final bool accepted;
  final ValueChanged<bool> onAcceptedChanged;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Padding(
      padding: const EdgeInsets.only(bottom: AppSpacing.s12),
      child: AppCard(
        padding: const EdgeInsets.all(AppSpacing.s16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              policy.title,
              style: theme.textTheme.bodyLarge?.copyWith(
                fontWeight: FontWeight.w600,
              ),
            ),
            const SizedBox(height: AppSpacing.s8),
            Container(
              constraints: const BoxConstraints(maxHeight: 180),
              width: double.infinity,
              padding: const EdgeInsets.all(AppSpacing.s12),
              decoration: BoxDecoration(
                color: theme.colorScheme.surfaceContainerHigh.withValues(
                  alpha: 0.5,
                ),
                borderRadius: AppRadii.smallRadius,
              ),
              child: SingleChildScrollView(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    for (final paragraph in policy.paragraphs)
                      Padding(
                        padding: const EdgeInsets.only(bottom: AppSpacing.s8),
                        child: Text(
                          paragraph,
                          style: theme.textTheme.bodyMedium,
                        ),
                      ),
                  ],
                ),
              ),
            ),
            if (policy.requiresAcceptance)
              CheckboxListTile(
                contentPadding: EdgeInsets.zero,
                controlAffinity: ListTileControlAffinity.leading,
                value: accepted,
                onChanged: (value) => onAcceptedChanged(value ?? false),
                title: Text(context.l10n.iHaveReadAndAccept(policy.title)),
              )
            else
              Padding(
                padding: const EdgeInsets.only(top: AppSpacing.s8),
                child: AppText(
                  AppString.forYourInformation,
                  style: theme.textTheme.bodySmall?.copyWith(
                    color: theme.colorScheme.onSurfaceVariant,
                  ),
                ),
              ),
          ],
        ),
      ),
    );
  }
}
