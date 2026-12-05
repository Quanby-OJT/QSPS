import 'package:flutter/material.dart';

/// Spacing scale (RON-268). Use these for padding, gaps and margins.
class AppSpacing {
  AppSpacing._();

  static const double s2 = 2.0;
  static const double s4 = 4.0;
  static const double s8 = 8.0;
  static const double s12 = 12.0;
  static const double s16 = 16.0;
  static const double s20 = 20.0;
  static const double s24 = 24.0;
  static const double s32 = 32.0;
  static const double s48 = 48.0;

  /// Horizontal padding of a full screen's content.
  static const double screen = s24;
}

/// Corner radii.
class AppRadii {
  AppRadii._();

  static const double small = 8.0;
  static const double medium = 12.0;
  static const double large = 16.0;
  static const double pill = 24.0;
  static const double circle = 999.0;

  static final BorderRadius smallRadius = BorderRadius.circular(small);
  static final BorderRadius mediumRadius = BorderRadius.circular(medium);
  static final BorderRadius largeRadius = BorderRadius.circular(large);
  static final BorderRadius pillRadius = BorderRadius.circular(pill);
}

/// Fixed sizes: touch targets, buttons, icons.
class AppSizes {
  AppSizes._();

  /// The smallest tap target allowed (Material / WCAG 2.5.5).
  static const double minTapTarget = 48.0;

  /// Height of [AppButton].
  static const double buttonHeight = 52.0;

  static const double iconSmall = 18.0;
  static const double iconMedium = 24.0;
  static const double iconLarge = 48.0;
  static const double iconHero = 64.0;

  /// The width content stops growing at on tablets.
  static const double maxContentWidth = 560.0;
}

class AppShadows {
  AppShadows._();

  static BoxShadow subtle(ColorScheme colorScheme) {
    return BoxShadow(
      offset: const Offset(0, 2),
      blurRadius: 20,
      color: colorScheme.shadow.withValues(alpha: 0.06),
    );
  }

  /// The small drop shadow under a switch thumb or a floating chip.
  static BoxShadow thumb(ColorScheme colorScheme) {
    return BoxShadow(
      offset: const Offset(0, 2),
      blurRadius: 4,
      color: colorScheme.shadow.withValues(alpha: 0.12),
    );
  }
}

class AppMotion {
  AppMotion._();

  static const Duration durationFast = Duration(milliseconds: 200);
  static const Duration durationStandard = Duration(milliseconds: 300);

  /// One full sweep of an [AppSkeleton] shimmer.
  static const Duration skeletonPulse = Duration(milliseconds: 1200);

  static const Curve enterCurve = Curves.easeOutCubic;
  static const Curve transitionCurve = Curves.easeInOutQuart;
}

/// Typography tokens. Sizes come from the theme's [TextTheme]; never write a
/// `fontSize:` in a widget.
class AppTypography {
  AppTypography._();

  /// The bundled brand font (assets/fonts, SIL Open Font License).
  static const String fontFamily = 'NotoSans';

  /// Hides a form field's built-in error line when the widget draws its own
  /// error text underneath (see `AppTextField`).
  static const TextStyle hiddenErrorStyle = TextStyle(height: 0, fontSize: 0);
}
