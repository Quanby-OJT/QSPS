import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/navigation/app_router.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/bookings/data/booking_format.dart';
import 'package:mobile/features/bookings/presentation/widgets/wizard_common.dart';
import 'package:mobile/features/payments/data/payment_models.dart';
import 'package:mobile/features/payments/presentation/providers/pay_controller.dart';
import 'package:mobile/features/payments/presentation/providers/payment_progress_controller.dart';
import 'package:mobile/features/payments/presentation/screens/receipt_screen.dart';
import 'package:mobile/shared/widgets/app_button.dart';
import 'package:mobile/shared/widgets/app_card.dart';

/// Where the client lands after checkout, whether the browser closed, they
/// came back from a wallet app, or they opened a return link.
///
/// It shows "confirming" and asks the server every few seconds until the
/// provider's signed notification has been processed. It never marks the
/// booking paid itself: arriving here proves nothing about the payment.
class PaymentReturnScreen extends ConsumerStatefulWidget {
  const PaymentReturnScreen({super.key, required this.paymentId});

  /// From the link, or null when the link has no payment number.
  final int? paymentId;

  @override
  ConsumerState<PaymentReturnScreen> createState() =>
      _PaymentReturnScreenState();
}

class _PaymentReturnScreenState extends ConsumerState<PaymentReturnScreen>
    with WidgetsBindingObserver {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _begin();
  }

  @override
  void didUpdateWidget(PaymentReturnScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    // Another return link opened while this screen was showing.
    if (oldWidget.paymentId != widget.paymentId) _begin();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  void _begin() {
    final id = widget.paymentId;
    if (id == null) return;
    // A provider may not change while the tree is building.
    Future.microtask(() {
      if (mounted) ref.read(paymentProgressProvider.notifier).begin(id);
    });
  }

  /// Coming back from a wallet app: ask again at once instead of waiting for
  /// the next round.
  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed && widget.paymentId != null) {
      ref.read(paymentProgressProvider.notifier).refreshIfUnsettled();
    }
  }

  void _home() => context.go(AppRoutes.home);

  @override
  Widget build(BuildContext context) {
    final state = ref.watch(paymentProgressProvider);

    return Scaffold(
      appBar: AppBar(title: const Text('Payment')),
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(AppSpacing.s24),
          child: widget.paymentId == null
              ? _MissingPayment(onHome: _home)
              : _Body(
                  state: state,
                  onHome: _home,
                  onCheckAgain: () =>
                      ref.read(paymentProgressProvider.notifier).checkAgain(),
                  onPayAgain: (payment) => context.pushReplacement(
                    AppRoutes.pay,
                    extra: PayArgs(
                      bookingId: payment.bookingId,
                      referenceNumber: payment.referenceNumber,
                    ),
                  ),
                  onViewReceipt: (payment) => context.push<void>(
                    AppRoutes.receipt,
                    extra: ReceiptArgs(
                      paymentId: payment.paymentId,
                      receiptNumber: payment.receiptNumber!,
                    ),
                  ),
                ),
        ),
      ),
    );
  }
}

class _MissingPayment extends StatelessWidget {
  const _MissingPayment({required this.onHome});

  final VoidCallback onHome;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const ProblemBanner(
          title: 'This link is missing its payment number.',
          message: 'Open your booking from the Home screen to see its payment.',
        ),
        const SizedBox(height: AppSpacing.s16),
        AppButton(onPressed: onHome, child: const Text('Back to home')),
      ],
    );
  }
}

class _Body extends StatelessWidget {
  const _Body({
    required this.state,
    required this.onHome,
    required this.onCheckAgain,
    required this.onPayAgain,
    required this.onViewReceipt,
  });

  final PaymentProgressState state;
  final VoidCallback onHome;
  final VoidCallback onCheckAgain;
  final void Function(PaymentStatus payment) onPayAgain;
  final void Function(PaymentStatus payment) onViewReceipt;

  @override
  Widget build(BuildContext context) {
    final payment = state.payment;

    // Nothing is known yet.
    if (payment == null) {
      if (state.problem != null && !state.checking) {
        return Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            ProblemBanner(
              title: 'We could not check your payment.',
              message: state.problem!,
            ),
            const SizedBox(height: AppSpacing.s12),
            AppButton(onPressed: onCheckAgain, child: const Text('Try again')),
            const SizedBox(height: AppSpacing.s8),
            AppButton(
              onPressed: onHome,
              isSecondary: true,
              child: const Text('Back to home'),
            ),
          ],
        );
      }
      return const LoadingView(label: 'Checking your payment…');
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        _Summary(payment: payment),
        const SizedBox(height: AppSpacing.s16),
        _Outcome(
          state: state,
          payment: payment,
          onCheckAgain: onCheckAgain,
          onPayAgain: () => onPayAgain(payment),
          onViewReceipt: () => onViewReceipt(payment),
        ),
        const SizedBox(height: AppSpacing.s16),
        AppButton(
          onPressed: onHome,
          isSecondary: true,
          child: const Text('Back to home'),
        ),
      ],
    );
  }
}

class _Summary extends StatelessWidget {
  const _Summary({required this.payment});

  final PaymentStatus payment;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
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
            payment.referenceNumber,
            style: theme.textTheme.titleLarge?.copyWith(
              fontWeight: FontWeight.w700,
              letterSpacing: 0.5,
            ),
          ),
          const SizedBox(height: AppSpacing.s8),
          Text(
            'Amount ${formatPesos(payment.amountCentavos)}',
            style: theme.textTheme.bodyLarge?.copyWith(
              fontWeight: FontWeight.w600,
            ),
          ),
        ],
      ),
    );
  }
}

class _Outcome extends StatelessWidget {
  const _Outcome({
    required this.state,
    required this.payment,
    required this.onCheckAgain,
    required this.onPayAgain,
    required this.onViewReceipt,
  });

  final PaymentProgressState state;
  final PaymentStatus payment;
  final VoidCallback onCheckAgain;
  final VoidCallback onPayAgain;
  final VoidCallback onViewReceipt;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);

    switch (payment.outcome) {
      case PaymentOutcome.waiting:
        if (state.timedOut) {
          return Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Chip(label: Text('Still confirming')),
              const SizedBox(height: AppSpacing.s8),
              Text(
                'The provider has not confirmed your payment yet. If you '
                'completed the payment, it will be confirmed automatically; '
                'check your booking again later.',
                style: theme.textTheme.bodyMedium,
              ),
              const SizedBox(height: AppSpacing.s12),
              AppButton(
                onPressed: onCheckAgain,
                child: const Text('Check again'),
              ),
            ],
          );
        }
        return Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Chip(label: Text('Confirming payment')),
            const SizedBox(height: AppSpacing.s8),
            Text(
              'We are waiting for the payment provider to confirm your '
              'payment. This page updates by itself; please do not pay again.',
              style: theme.textTheme.bodyMedium,
            ),
            if (state.problem != null) ...[
              const SizedBox(height: AppSpacing.s8),
              Text(
                'We could not reach the server just now. Trying again…',
                style: theme.textTheme.bodySmall?.copyWith(
                  color: theme.colorScheme.error,
                ),
              ),
            ],
            if (state.checking) ...[
              const SizedBox(height: AppSpacing.s12),
              const LinearProgressIndicator(),
            ],
          ],
        );

      case PaymentOutcome.succeeded:
        // Only the server's word makes this "paid".
        final secured = payment.bookingStatus == 'paid';
        return Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Icon(Icons.check_circle, color: theme.colorScheme.primary),
                const SizedBox(width: AppSpacing.s8),
                Expanded(
                  child: Text(
                    'Payment received',
                    style: theme.textTheme.titleLarge?.copyWith(
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: AppSpacing.s8),
            Text(
              secured
                  ? 'Your payment is confirmed and your slot is secured.'
                  : 'Your payment was received, but your booking needs a '
                        'review by BOQ staff. They will contact you.',
              style: theme.textTheme.bodyMedium,
            ),
            if (payment.receiptNumber != null) ...[
              const SizedBox(height: AppSpacing.s12),
              Text(
                'e-Receipt',
                style: theme.textTheme.bodySmall?.copyWith(
                  color: theme.colorScheme.onSurfaceVariant,
                ),
              ),
              SelectableText(
                payment.receiptNumber!,
                style: theme.textTheme.titleMedium?.copyWith(
                  fontWeight: FontWeight.w700,
                ),
              ),
              const SizedBox(height: AppSpacing.s12),
              AppButton(
                onPressed: onViewReceipt,
                child: const Text('View e-Receipt'),
              ),
            ],
          ],
        );

      case PaymentOutcome.notCompleted:
        return Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            ProblemBanner(
              title: 'Payment not completed',
              message: payment.canPayAgain
                  ? 'The payment did not go through. Your booking is still '
                        'waiting for payment until its hold ends.'
                  : 'The payment did not go through, and this booking can no '
                        'longer be paid.',
            ),
            if (payment.canPayAgain) ...[
              const SizedBox(height: AppSpacing.s12),
              AppButton(onPressed: onPayAgain, child: const Text('Pay again')),
            ],
          ],
        );

      case PaymentOutcome.refunded:
        return Text(
          'This payment was refunded.',
          style: theme.textTheme.bodyMedium,
        );

      case PaymentOutcome.unknown:
        return Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'We could not tell how this payment went. Check again in a '
              'moment.',
              style: theme.textTheme.bodyMedium,
            ),
            const SizedBox(height: AppSpacing.s12),
            AppButton(
              onPressed: onCheckAgain,
              child: const Text('Check again'),
            ),
          ],
        );
    }
  }
}
