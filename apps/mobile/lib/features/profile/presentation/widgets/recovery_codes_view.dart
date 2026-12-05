import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/shared/widgets/app_button.dart';
import 'package:mobile/shared/widgets/app_card.dart';
import 'package:mobile/shared/widgets/app_toast.dart';
import 'package:mobile/shared/widgets/app_text.dart';

/// The single-use recovery codes, two to a row, with a Copy all button.
class RecoveryCodesView extends StatelessWidget {
  const RecoveryCodesView({super.key, required this.codes});

  final List<String> codes;

  Future<void> _copy(BuildContext context) async {
    await Clipboard.setData(ClipboardData(text: codes.join('\n')));
    if (!context.mounted) return;
    AppToast.success(
      context,
      'Recovery codes copied. Keep them somewhere safe.',
    );
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final codeStyle = theme.textTheme.titleMedium?.copyWith(
      fontFamily: 'monospace',
      fontWeight: FontWeight.w600,
      letterSpacing: 1,
      color: theme.colorScheme.onSurface,
    );

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        AppCard(
          margin: EdgeInsets.zero,
          padding: const EdgeInsets.all(AppSpacing.s16),
          child: Semantics(
            label: 'Recovery codes: ${codes.join(', ')}',
            child: ExcludeSemantics(
              child: Wrap(
                alignment: WrapAlignment.center,
                spacing: AppSpacing.s24,
                runSpacing: AppSpacing.s12,
                children: [
                  for (final code in codes)
                    SelectableText(code, style: codeStyle),
                ],
              ),
            ),
          ),
        ),
        const SizedBox(height: AppSpacing.s12),
        AppButton(
          onPressed: () => _copy(context),
          isSecondary: true,
          icon: Icons.copy_all_outlined,
          child: const AppText(AppString.copyAllCodes),
        ),
      ],
    );
  }
}
