import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/bookings/presentation/providers/booking_wizard_controller.dart';
import 'package:mobile/features/bookings/presentation/widgets/steps/cart_step.dart';
import 'package:mobile/features/bookings/presentation/widgets/steps/done_step.dart';
import 'package:mobile/features/bookings/presentation/widgets/steps/location_step.dart';
import 'package:mobile/features/bookings/presentation/widgets/steps/questions_step.dart';
import 'package:mobile/features/bookings/presentation/widgets/steps/review_step.dart';
import 'package:mobile/features/bookings/presentation/widgets/steps/service_step.dart';
import 'package:mobile/features/bookings/presentation/widgets/steps/slot_step.dart';
import 'package:mobile/features/bookings/presentation/widgets/wizard_common.dart';
import 'package:mobile/core/theme/app_colors.dart';
import 'package:mobile/shared/widgets/app_dialog.dart';
import 'package:mobile/shared/widgets/app_motion.dart';
import 'package:mobile/shared/layout/app_layout.dart';
import 'package:mobile/shared/widgets/app_text.dart';

/// Book an appointment (MOB-2): choose Services, a location and a date and
/// time for each, answer the questions, review, and confirm once.
///
/// The back button goes one step back. It leaves the screen only from the
/// first step or the cart, and asks first when the cart has something in it.
class BookingWizardScreen extends ConsumerWidget {
  const BookingWizardScreen({super.key});

  bool _canLeaveAtOnce(BookingWizardState state) {
    if (state.step == WizardStep.done) return true;
    return state.cart.isEmpty &&
        (state.step == WizardStep.service || state.step == WizardStep.cart);
  }

  Future<bool> _confirmLeave(BuildContext context) {
    return AppDialog.confirm(
      context,
      title: 'Leave this booking?',
      message:
          'Nothing has been booked yet. If you leave now, your choices are '
          'lost.',
      confirmLabel: 'Leave',
      cancelLabel: 'Keep booking',
      destructive: true,
      icon: Icons.exit_to_app,
    );
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final state = ref.watch(bookingWizardProvider);
    final controller = ref.read(bookingWizardProvider.notifier);

    return PopScope(
      canPop: _canLeaveAtOnce(state) && !state.submitting,
      onPopInvokedWithResult: (didPop, _) async {
        if (didPop || state.submitting) return;
        if (controller.stepBack()) return;
        final leave = await _confirmLeave(context);
        if (leave && context.mounted) context.pop();
      },
      child: Scaffold(
        appBar: AppBar(title: const AppText(AppString.bookAnAppointment)),
        body: SafeArea(
          child: Stack(
            children: [
              SingleChildScrollView(
                padding: contentPadding(context, vertical: AppSpacing.s24),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    StepHeader(step: state.step),
                    AppStepSwitcher(
                      step: state.step.index,
                      child: _stepView(state.step),
                    ),
                  ],
                ),
              ),
              if (state.submitting)
                Positioned.fill(
                  child: ColoredBox(
                    color: AppColors.of(context).scrim,
                    child: const LoadingView(label: 'Reserving your slots'),
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _stepView(WizardStep step) {
    switch (step) {
      case WizardStep.service:
        return const ServiceStep();
      case WizardStep.location:
        return const LocationStep();
      case WizardStep.slot:
        return const SlotStep();
      case WizardStep.cart:
        return const CartStep();
      case WizardStep.questions:
        return const QuestionsStep();
      case WizardStep.review:
        return const ReviewStep();
      case WizardStep.done:
        return const DoneStep();
    }
  }
}
