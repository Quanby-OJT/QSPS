import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/bookings/data/booking_cart.dart';
import 'package:mobile/features/bookings/data/booking_format.dart';
import 'package:mobile/features/bookings/presentation/providers/booking_wizard_controller.dart';
import 'package:mobile/features/bookings/presentation/widgets/wizard_common.dart';
import 'package:mobile/shared/widgets/app_button.dart';
import 'package:mobile/shared/widgets/app_card.dart';
import 'package:mobile/shared/widgets/app_text.dart';

/// Step 4: the Services chosen so far. Add more, change a time, or remove one.
class CartStep extends ConsumerWidget {
  const CartStep({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final state = ref.watch(bookingWizardProvider);
    final controller = ref.read(bookingWizardProvider.notifier);
    final theme = Theme.of(context);
    final cart = state.cart;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        AppText(
          AppString.yourServices,
          style: theme.textTheme.titleLarge?.copyWith(
            fontWeight: FontWeight.w700,
          ),
        ),
        const SizedBox(height: AppSpacing.s16),
        if (state.checkoutProblem != null) ...[
          ProblemBanner(
            title: 'Nothing was booked yet.',
            message: state.checkoutProblem!,
          ),
          const SizedBox(height: AppSpacing.s16),
        ],
        if (cart.isEmpty)
          const AppText(AppString.noServicesAddedYet)
        else
          for (final item in cart)
            Padding(
              padding: const EdgeInsets.only(bottom: AppSpacing.s12),
              child: _CartItemCard(
                item: item,
                onChangeTime: () => controller.changeTime(item),
                onRemove: () => controller.removeFromCart(item.serviceId),
              ),
            ),
        if (cart.isNotEmpty) ...[
          const SizedBox(height: AppSpacing.s4),
          Text(
            context.l10n.cartTotalForServices(
              formatPesos(cartTotalCentavos(cart)),
              cart.length,
            ),
            style: theme.textTheme.bodyLarge?.copyWith(
              fontWeight: FontWeight.w600,
            ),
          ),
        ],
        const SizedBox(height: AppSpacing.s16),
        if (canAddToCart(cart))
          AppButton(
            onPressed: controller.addAnotherService,
            isSecondary: true,
            child: const AppText(AppString.addAnotherService),
          )
        else
          Text(
            context.l10n.youCanBookUpToServices(kMaxBookingItems),
            style: theme.textTheme.bodyMedium,
          ),
        WizardActions(
          onNext: isCartReady(cart) ? controller.continueFromCart : null,
          nextLabel: 'Continue',
        ),
      ],
    );
  }
}

class _CartItemCard extends StatelessWidget {
  const _CartItemCard({
    required this.item,
    required this.onChangeTime,
    required this.onRemove,
  });

  final CartItem item;
  final VoidCallback onChangeTime;
  final VoidCallback onRemove;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final slot = item.slot;
    return AppCard(
      padding: const EdgeInsets.all(AppSpacing.s16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: Text(
                  item.serviceName,
                  style: theme.textTheme.bodyLarge?.copyWith(
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ),
              Text(
                formatPesos(item.feeCentavos),
                style: theme.textTheme.bodyLarge?.copyWith(
                  fontWeight: FontWeight.w600,
                ),
              ),
            ],
          ),
          const SizedBox(height: 4),
          Text(
            slot == null
                ? '${item.locationName} · Choose a new time: the one you '
                      'picked is no longer available'
                : slotDetail(item.locationName, slot.startsAt, slot.endsAt),
            style: theme.textTheme.bodySmall?.copyWith(
              color: slot == null
                  ? theme.colorScheme.error
                  : theme.colorScheme.onSurfaceVariant,
            ),
          ),
          const SizedBox(height: AppSpacing.s8),
          Row(
            children: [
              OutlinedButton(
                onPressed: onChangeTime,
                child: Text(slot == null ? 'Choose a new time' : 'Change time'),
              ),
              const SizedBox(width: AppSpacing.s8),
              TextButton(
                onPressed: onRemove,
                child: const AppText(AppString.remove),
              ),
            ],
          ),
        ],
      ),
    );
  }
}
