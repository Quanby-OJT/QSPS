import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:mobile/core/theme/app_styles.dart';

/// Shared look of the sign-in, sign-up, reset, check-email, two-step and
/// unlock screens: one title style, one subtitle style, one hero
/// icon and content that stops growing at [AppSizes.maxContentWidth] on
/// tablets. Form behaviour (validation, autofill) belongs to the forms work.
class AuthStyles {
  AuthStyles._();

  /// The screen's main heading.
  static TextStyle? title(ThemeData theme) =>
      theme.textTheme.headlineMedium?.copyWith(
        fontWeight: FontWeight.w700,
        color: theme.colorScheme.onSurface,
        letterSpacing: -0.25,
        height: 1.15,
      );

  /// The line of help under the heading.
  static TextStyle? subtitle(ThemeData theme) => theme.textTheme.bodyLarge
      ?.copyWith(color: theme.colorScheme.onSurfaceVariant, height: 1.45);

  /// Side padding that keeps the form at most [AppSizes.maxContentWidth]
  /// wide, and never less than [AppSpacing.screen] from the edge.
  static EdgeInsets padding(BuildContext context) {
    final width = MediaQuery.sizeOf(context).width;
    final side = math.max(
      AppSpacing.screen,
      (width - AppSizes.maxContentWidth) / 2,
    );
    return EdgeInsets.symmetric(horizontal: side, vertical: AppSpacing.s16);
  }
}

/// The round icon at the top of an auth screen that has no logo.
class AuthHeroIcon extends StatelessWidget {
  const AuthHeroIcon({super.key, required this.icon, this.color});

  final IconData icon;

  /// Defaults to the primary colour; pass the error colour for a failure.
  final Color? color;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final foreground = color ?? scheme.primary;
    return Center(
      child: Container(
        padding: const EdgeInsets.all(AppSpacing.s20),
        decoration: BoxDecoration(
          color: foreground.withValues(alpha: 0.12),
          shape: BoxShape.circle,
        ),
        child: Icon(icon, size: AppSizes.iconLarge, color: foreground),
      ),
    );
  }
}
