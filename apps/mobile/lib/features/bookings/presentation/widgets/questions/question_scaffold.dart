import 'package:flutter/material.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/bookings/data/booking_models.dart';

/// The label above a question, its input, and its error underneath.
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
            const SizedBox(height: 4),
            Text(
              error!,
              style: theme.textTheme.bodySmall?.copyWith(
                color: theme.colorScheme.error,
              ),
            ),
          ],
        ],
      ),
    );
  }
}
