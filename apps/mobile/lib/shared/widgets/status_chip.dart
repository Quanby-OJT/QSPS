import 'package:flutter/material.dart';
import 'package:mobile/core/theme/app_colors.dart';
import 'package:mobile/core/theme/app_styles.dart';

export 'package:mobile/core/theme/app_colors.dart' show StatusTone;

/// A short coloured label such as "Paid" or "Waiting for payment".
///
/// Colours come from [AppColors] status tokens, which pass WCAG AA in light
/// and dark. Pick the [tone] from the status, never a colour.
class StatusChip extends StatelessWidget {
  const StatusChip({
    super.key,
    required this.label,
    required this.tone,
    this.icon,
  });

  final String label;
  final StatusTone tone;

  /// Optional leading icon, drawn in the label's colour.
  final IconData? icon;

  @override
  Widget build(BuildContext context) {
    final colors = AppColors.of(context).tone(tone);
    final textStyle = Theme.of(context).textTheme.labelMedium?.copyWith(
      color: colors.foreground,
      fontWeight: FontWeight.w700,
    );
    return Container(
      padding: const EdgeInsets.symmetric(
        horizontal: AppSpacing.s12 - AppSpacing.s2,
        vertical: AppSpacing.s4,
      ),
      decoration: BoxDecoration(
        color: colors.background,
        borderRadius: AppRadii.pillRadius,
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (icon != null) ...[
            Icon(icon, size: AppSizes.iconSmall - 4, color: colors.foreground),
            const SizedBox(width: AppSpacing.s4),
          ],
          Flexible(child: Text(label, style: textStyle)),
        ],
      ),
    );
  }
}
