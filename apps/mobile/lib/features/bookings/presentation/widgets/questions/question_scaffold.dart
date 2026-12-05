import 'package:flutter/material.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/bookings/data/booking_models.dart';
import 'package:mobile/shared/widgets/app_form.dart';

/// The label above a question, its input, and its error underneath.
///
/// The error is drawn here, once, in readable text; inputs only turn their
/// border red through [questionInputDecoration].
class QuestionScaffold extends StatelessWidget {
  const QuestionScaffold({
    super.key,
    required this.field,
    required this.error,
    required this.child,
  });

  final FormFieldDef field;
  final String? error;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Padding(
      padding: const EdgeInsets.only(bottom: AppSpacing.s16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Semantics(
            label: field.isRequired ? '${field.label} (required)' : null,
            excludeSemantics: field.isRequired,
            child: Text.rich(
              TextSpan(
                text: field.label,
                children: [
                  if (field.isRequired)
                    TextSpan(
                      text: ' *',
                      style: TextStyle(color: theme.colorScheme.error),
                    ),
                ],
              ),
              style: theme.textTheme.bodyMedium?.copyWith(
                fontWeight: FontWeight.w600,
              ),
            ),
          ),
          const SizedBox(height: AppSpacing.s8),
          child,
          if (error != null) ...[
            const SizedBox(height: AppSpacing.s4),
            QuestionError(message: error!),
          ],
        ],
      ),
    );
  }
}

/// Scrolls the first question with an error into view and puts the cursor in
/// it when it takes text. [root] is any context above the questions. Returns
/// whether a question with an error was found.
bool revealFirstQuestionError(BuildContext root) {
  BuildContext? first;
  void visit(Element element) {
    if (first != null) return;
    final widget = element.widget;
    if (widget is QuestionScaffold && widget.error != null) {
      first = element;
      return;
    }
    element.visitChildren(visit);
  }

  (root as Element).visitChildren(visit);
  final found = first;
  if (found == null) return false;
  AppForm.reveal(found);
  return true;
}

/// The decoration of a question's text input. With [hasError] the border
/// turns red; the message itself is shown by [QuestionScaffold] (the input's
/// own error line is kept empty and zero-height, so it is not read twice).
InputDecoration questionInputDecoration({
  required bool hasError,
  String? hintText,
  Widget? suffixIcon,
}) {
  return InputDecoration(
    hintText: hintText,
    border: const OutlineInputBorder(),
    suffixIcon: suffixIcon,
    errorText: hasError ? '' : null,
    errorStyle: AppTypography.hiddenErrorStyle,
  );
}

/// A question's error: an icon and the message, announced when it appears.
class QuestionError extends StatelessWidget {
  const QuestionError({super.key, required this.message});

  final String message;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final color = theme.colorScheme.error;
    return Semantics(
      liveRegion: true,
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(Icons.error_outline, size: AppSizes.iconSmall, color: color),
          const SizedBox(width: AppSpacing.s4),
          Expanded(
            child: Text(
              message,
              style: theme.textTheme.bodySmall?.copyWith(color: color),
            ),
          ),
        ],
      ),
    );
  }
}
