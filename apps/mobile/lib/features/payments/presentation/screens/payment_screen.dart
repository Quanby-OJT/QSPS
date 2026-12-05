import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/navigation/app_router.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/bookings/data/booking_format.dart';
import 'package:mobile/features/bookings/presentation/widgets/wizard_common.dart';
import 'package:mobile/features/payments/data/checkout_navigation.dart';
import 'package:mobile/features/payments/data/payment_models.dart';
import 'package:mobile/features/payments/presentation/providers/pay_controller.dart';
import 'package:mobile/features/payments/presentation/providers/payments_providers.dart';
import 'package:mobile/shared/widgets/app_card.dart';
import 'package:mobile/shared/widgets/app_states.dart';

/// Pay a booking online: pick a channel, see the total with its convenience
/// fee, and open the provider's checkout in the in-app browser.
class PaymentScreen extends ConsumerStatefulWidget {
  const PaymentScreen({super.key, required this.args});

  final PayArgs args;

  @override
  ConsumerState<PaymentScreen> createState() => _PaymentScreenState();
}

class _PaymentScreenState extends ConsumerState<PaymentScreen> {
  Future<void> _pay() async {
    final checkout = await ref
        .read(payProvider.notifier)
        .start(widget.args.bookingId);
    if (checkout == null || !mounted) return;

    // The browser closes when the provider sends the client back, or when the
    // client closes it. Either way the next thing to do is ask the server.
    await context.push<void>(
      AppRoutes.checkout,
      extra: CheckoutArgs(
        paymentId: checkout.paymentId,
        checkoutUrl: checkout.checkoutUrl,
      ),
    );
    if (!mounted) return;
    context.pushReplacement(paymentReturnLocation(checkout.paymentId));
  }

  @override
  Widget build(BuildContext context) {
    final args = widget.args;
    final state = ref.watch(payProvider);
    final controller = ref.read(payProvider.notifier);
    final channels = ref.watch(checkoutChannelsProvider(args.bookingId));

    final offered = channels.value?.data;
    CheckoutChannel? selected;
    for (final channel in offered?.channels ?? const <CheckoutChannel>[]) {
      if (channel.code == state.channelCode) selected = channel;
    }

    return PopScope(
      canPop: !state.submitting,
      child: Scaffold(
        appBar: AppBar(title: const Text('Pay online')),
        body: SafeArea(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(AppSpacing.s24),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                if (args.referenceNumber != null) ...[
                  _BookingCard(args: args),
                  const SizedBox(height: AppSpacing.s16),
                ],
                channels.when(
                  loading: () =>
                      const StepSkeleton(label: 'Loading payment options'),
                  error: (_, _) => LoadFailedView(
                    message: 'Something went wrong. Please try again.',
                    onRetry: () => ref.invalidate(
                      checkoutChannelsProvider(args.bookingId),
                    ),
                  ),
                  data: (lookup) {
                    final checkout = lookup.data;
                    if (checkout == null) {
                      return LoadFailedView(
                        message:
                            lookup.failure ??
                            'Something went wrong. Please try again.',
                        onRetry: () => ref.invalidate(
                          checkoutChannelsProvider(args.bookingId),
                        ),
                      );
                    }
                    if (checkout.channels.isEmpty) {
                      return EmptyState(
                        icon: Icons.payments_outlined,
                        title: 'No online payment right now',
                        message:
                            'Online payment is not available right now. Your '
                            'booking is saved; you can pay later or at the '
                            'BOQ office.',
                        actionLabel: 'Check again',
                        onAction: () => ref.invalidate(
                          checkoutChannelsProvider(args.bookingId),
                        ),
                      );
                    }
                    return _ChannelPicker(
                      checkout: checkout,
                      selected: selected,
                      busy: state.submitting,
                      onPick: controller.pick,
                    );
                  },
                ),
                if (state.problem != null) ...[
                  const SizedBox(height: AppSpacing.s16),
                  ProblemBanner(
                    title: 'The payment was not started.',
                    message: state.problem!,
                  ),
                ],
                if (offered != null && offered.channels.isNotEmpty)
                  WizardActions(
                    onBack: state.submitting
                        ? null
                        : () => Navigator.of(context).maybePop(),
                    backLabel: 'Cancel',
                    onNext: selected == null || state.submitting ? null : _pay,
                    isLoading: state.submitting,
                    nextLabel: selected == null
                        ? 'Choose how to pay'
                        : 'Pay ${formatPesos(selected.totalCentavos)}',
                  ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _BookingCard extends StatelessWidget {
  const _BookingCard({required this.args});

  final PayArgs args;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final deadline = args.holdExpiresAt;
    return AppCard(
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
          SelectableText(
            args.referenceNumber!,
            style: theme.textTheme.titleLarge?.copyWith(
              fontWeight: FontWeight.w700,
              letterSpacing: 0.5,
            ),
          ),
          if (deadline != null) ...[
            const SizedBox(height: AppSpacing.s8),
            Text(
              'Pay by ${deadlineLabel(deadline)} to keep your slot.',
              style: theme.textTheme.bodyMedium,
            ),
          ],
        ],
      ),
    );
  }
}

class _ChannelPicker extends StatelessWidget {
  const _ChannelPicker({
    required this.checkout,
    required this.selected,
    required this.busy,
    required this.onPick,
  });

  final CheckoutChannels checkout;
  final CheckoutChannel? selected;
  final bool busy;
  final ValueChanged<String> onPick;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          'Choose how to pay',
          style: theme.textTheme.titleMedium?.copyWith(
            fontWeight: FontWeight.w700,
          ),
        ),
        const SizedBox(height: AppSpacing.s8),
        for (final channel in checkout.channels)
          Padding(
            padding: const EdgeInsets.only(bottom: AppSpacing.s8),
            child: ChoiceTile(
              title: channel.name,
              subtitle: channel.hasFee
                  ? '+ ${formatPesos(channel.convenienceFeeCentavos)} '
                        'convenience fee'
                  : 'No convenience fee',
              selected: selected?.code == channel.code,
              onTap: busy ? null : () => onPick(channel.code),
            ),
          ),
        if (selected != null) ...[
          const SizedBox(height: AppSpacing.s8),
          _Breakdown(
            subtotalCentavos: checkout.subtotalCentavos,
            channel: selected!,
          ),
        ],
        const SizedBox(height: AppSpacing.s12),
        Text(
          'You will pay on your payment provider\'s secure page. Your booking '
          'is marked paid only after the provider confirms your payment.',
          style: theme.textTheme.bodySmall?.copyWith(
            color: theme.colorScheme.onSurfaceVariant,
          ),
        ),
      ],
    );
  }
}

class _Breakdown extends StatelessWidget {
  const _Breakdown({required this.subtotalCentavos, required this.channel});

  final int subtotalCentavos;
  final CheckoutChannel channel;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    Widget row(String label, String value, {bool bold = false}) {
      final style = bold
          ? theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700)
          : theme.textTheme.bodyMedium;
      return Padding(
        padding: const EdgeInsets.symmetric(vertical: 2),
        child: Row(
          children: [
            Expanded(child: Text(label, style: style)),
            Text(value, style: style),
          ],
        ),
      );
    }

    return Semantics(
      liveRegion: true,
      child: AppCard(
        padding: const EdgeInsets.all(AppSpacing.s16),
        child: Column(
          children: [
            row('Service fees', formatPesos(subtotalCentavos)),
            row(
              'Convenience fee (${channel.name})',
              formatPesos(channel.convenienceFeeCentavos),
            ),
            const Divider(height: AppSpacing.s16),
            row('Total to pay', formatPesos(channel.totalCentavos), bold: true),
          ],
        ),
      ),
    );
  }
}
