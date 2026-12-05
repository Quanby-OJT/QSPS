import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/bookings/presentation/providers/booking_wizard_controller.dart';
import 'package:mobile/features/bookings/presentation/widgets/questions/question_scaffold.dart';
import 'package:mobile/features/bookings/presentation/widgets/questions/questionnaire_fields.dart';
import 'package:mobile/features/bookings/presentation/widgets/wizard_common.dart';
import 'package:mobile/shared/widgets/app_toast.dart';

/// Step 5: the questionnaire of every Service that has one.
class QuestionsStep extends ConsumerWidget {
  const QuestionsStep({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final state = ref.watch(bookingWizardProvider);
    final controller = ref.read(bookingWizardProvider.notifier);
    final theme = Theme.of(context);

    Widget body;
    if (state.formsPhase == LoadPhase.failed) {
      body = LoadFailedView(
        message: 'The questions could not be loaded.',
        onRetry: controller.retryForms,
      );
    } else if (state.formsPhase != LoadPhase.ready) {
      body = const LoadingView(label: 'Loading questions');
    } else if (state.itemsWithForms.isEmpty) {
      body = const Text('None of your services has questions to answer.');
    } else {
      body = Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          for (final entry in state.itemsWithForms) ...[
            Container(
              width: double.infinity,
              padding: const EdgeInsets.all(AppSpacing.s16),
              margin: const EdgeInsets.only(bottom: AppSpacing.s16),
              decoration: BoxDecoration(
                color: theme.colorScheme.surfaceContainerLow,
                borderRadius: AppRadii.mediumRadius,
                border: Border.all(color: theme.colorScheme.outlineVariant),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    entry.item.serviceName,
                    style: theme.textTheme.titleMedium?.copyWith(
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                  const SizedBox(height: AppSpacing.s16),
                  QuestionnaireFields(
                    serviceId: entry.item.serviceId,
                    form: entry.form,
                    answers: state.answers[entry.item.serviceId] ?? const {},
                    errors: state.formErrors[entry.item.serviceId] ?? const {},
                    fileNames: state.fileNames,
                    onChanged: (fieldId, value) => controller.setAnswer(
                      entry.item.serviceId,
                      fieldId,
                      value,
                    ),
                    onFileUploaded: (fieldId, upload) =>
                        controller.setFileAnswer(
                          entry.item.serviceId,
                          fieldId,
                          fileKey: upload.fileKey,
                          fileName: upload.fileName,
                        ),
                  ),
                ],
              ),
            ),
          ],
        ],
      );
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          'Answer the questions',
          style: theme.textTheme.titleLarge?.copyWith(
            fontWeight: FontWeight.w700,
          ),
        ),
        const SizedBox(height: AppSpacing.s4),
        Text(
          'BOQ staff use your answers to prepare for your visit. Questions '
          'marked * are required. You can change your answers until you pay.',
          style: theme.textTheme.bodyMedium?.copyWith(
            color: theme.colorScheme.onSurfaceVariant,
          ),
        ),
        const SizedBox(height: AppSpacing.s16),
        if (state.formProblem != null) ...[
          ProblemBanner(
            title: 'Nothing was booked yet.',
            message: state.formProblem!,
          ),
          const SizedBox(height: AppSpacing.s16),
        ],
        body,
        WizardActions(
          onBack: controller.stepBack,
          onNext: state.formsPhase == LoadPhase.ready
              ? () async {
                  final moved = await controller.continueFromQuestions();
                  if (!moved && context.mounted) {
                    // Show the first answer that needs fixing, once the
                    // errors are drawn.
                    WidgetsBinding.instance.addPostFrameCallback((_) {
                      if (context.mounted) revealFirstQuestionError(context);
                    });
                    AppToast.show(
                      context,
                      title: 'Check your answers',
                      message: 'Some answers need fixing.',
                      type: AppToastType.warning,
                    );
                  }
                }
              : null,
          nextLabel: 'Review booking',
        ),
      ],
    );
  }
}
