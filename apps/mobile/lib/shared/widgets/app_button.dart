import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import '../../core/theme/app_styles.dart';

/// The app's main button: full-width friendly, 52 px tall, BOQ
/// blue. [isSecondary] gives a quiet tonal button; [isDestructive] a red one
/// for actions that delete or cancel. [isLoading] swaps the label for a
/// spinner and disables the button. A press gives a light haptic tick.
class AppButton extends StatelessWidget {
  final VoidCallback? onPressed;
  final Widget child;
  final bool isSecondary;
  final bool isDestructive;
  final bool isLoading;

  /// Optional leading icon.
  final IconData? icon;

  const AppButton({
    super.key,
    required this.onPressed,
    required this.child,
    this.isSecondary = false,
    this.isDestructive = false,
    this.isLoading = false,
    this.icon,
  });

  void _press() {
    HapticFeedback.lightImpact();
    onPressed?.call();
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);

    final scheme = theme.colorScheme;
    final Color color;
    final Color onColor;
    if (isDestructive) {
      color = scheme.error;
      onColor = scheme.onError;
    } else if (isSecondary) {
      color = scheme.surfaceContainerHigh;
      onColor = scheme.onSurface;
    } else {
      color = scheme.primary;
      onColor = scheme.onPrimary;
    }

    return Semantics(
      button: true,
      enabled: onPressed != null && !isLoading,
      child: AnimatedContainer(
        duration: AppMotion.durationFast,
        curve: AppMotion.enterCurve,
        height: AppSizes.buttonHeight,
        decoration: BoxDecoration(borderRadius: AppRadii.smallRadius),
        child: FilledButton(
          onPressed: isLoading || onPressed == null ? null : _press,
          style: FilledButton.styleFrom(
            backgroundColor: color,
            foregroundColor: onColor,
            disabledBackgroundColor: color.withValues(alpha: 0.5),
            disabledForegroundColor: onColor.withValues(alpha: 0.5),
            shape: RoundedRectangleBorder(borderRadius: AppRadii.smallRadius),
            padding: const EdgeInsets.symmetric(horizontal: AppSpacing.s24),
            elevation: 0,
          ),
          child: isLoading
              ? SizedBox(
                  height: 24,
                  width: 24,
                  child: CircularProgressIndicator(
                    strokeWidth: 2,
                    color: onColor,
                  ),
                )
              : DefaultTextStyle(
                  style: theme.textTheme.labelLarge!.copyWith(
                    color: onColor,
                    fontWeight: FontWeight.w600,
                  ),
                  child: icon == null
                      ? child
                      : Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Icon(icon, size: AppSizes.iconSmall + 2),
                            const SizedBox(width: AppSpacing.s8),
                            Flexible(child: child),
                          ],
                        ),
                ),
        ),
      ),
    );
  }
}

class AppTextButton extends StatelessWidget {
  final VoidCallback? onPressed;
  final Widget child;

  const AppTextButton({
    super.key,
    required this.onPressed,
    required this.child,
  });

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);

    return TextButton(
      onPressed: onPressed,
      style: TextButton.styleFrom(
        foregroundColor: theme.colorScheme.primary,
        minimumSize: const Size(AppSizes.minTapTarget, AppSizes.minTapTarget),
        shape: RoundedRectangleBorder(borderRadius: AppRadii.smallRadius),
        textStyle: theme.textTheme.bodyLarge?.copyWith(
          fontWeight: FontWeight.w600,
        ),
      ),
      child: child,
    );
  }
}
