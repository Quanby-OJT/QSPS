import 'dart:math' as math;

import 'package:flutter/widgets.dart';
import 'package:mobile/core/theme/app_styles.dart';

/// Width classes, following Material 3's window size classes.
enum AppWidthClass {
  /// Phones in portrait: under 600 dp.
  compact,

  /// Large phones in landscape, small tablets: 600 to 839 dp.
  medium,

  /// Tablets and wider: 840 dp and up.
  expanded,
}

/// Breakpoints for laying out a screen.
///
/// Decide from the space the widget really has (`LayoutBuilder`) or the
/// window ([of]); never from the device type.
abstract final class AppBreakpoints {
  static const double medium = 600;
  static const double expanded = 840;

  /// The class for a width in logical pixels.
  static AppWidthClass forWidth(double width) {
    if (width >= expanded) return AppWidthClass.expanded;
    if (width >= medium) return AppWidthClass.medium;
    return AppWidthClass.compact;
  }

  /// The class of the current window.
  static AppWidthClass of(BuildContext context) =>
      forWidth(MediaQuery.sizeOf(context).width);

  /// Grid columns for a set of equal tiles (quick actions and the like).
  static int columnsFor(double width) => switch (forWidth(width)) {
    AppWidthClass.compact => 2,
    AppWidthClass.medium => 3,
    AppWidthClass.expanded => 4,
  };
}

/// Keeps its child at most [maxWidth] wide and centred, so text fields and
/// cards never stretch across a tablet. On a phone it changes nothing.
class MaxWidthBox extends StatelessWidget {
  const MaxWidthBox({
    super.key,
    required this.child,
    this.maxWidth = AppSizes.maxContentWidth,
    this.alignment = Alignment.topCenter,
  });

  final Widget child;
  final double maxWidth;
  final AlignmentGeometry alignment;

  @override
  Widget build(BuildContext context) {
    return Align(
      alignment: alignment,
      child: ConstrainedBox(
        constraints: BoxConstraints(maxWidth: maxWidth),
        child: child,
      ),
    );
  }
}

/// Side padding for a scrolling page: [AppSpacing.screen] on a phone, and
/// enough on a wide screen to keep the content [maxWidth] wide.
///
/// Use it as a list's `padding` so the whole width still scrolls (a
/// [MaxWidthBox] around a list would leave dead margins that do not scroll).
///
/// [side] is the side padding on a phone.
EdgeInsets contentPadding(
  BuildContext context, {
  double maxWidth = AppSizes.maxContentWidth,
  double vertical = AppSpacing.s16,
  double side = AppSpacing.screen,
}) {
  final width = MediaQuery.sizeOf(context).width;
  final sides = math.max(side, (width - maxWidth) / 2);
  return EdgeInsets.symmetric(horizontal: sides, vertical: vertical);
}

/// Like [contentPadding], but with no side padding on a phone. For lists
/// whose rows bring their own side margins (settings groups, cards with a
/// margin).
EdgeInsets centeredPadding(
  BuildContext context, {
  double maxWidth = AppSizes.maxContentWidth,
  double vertical = 0,
}) {
  final width = MediaQuery.sizeOf(context).width;
  final side = math.max(0.0, (width - maxWidth) / 2);
  return EdgeInsets.symmetric(horizontal: side, vertical: vertical);
}

/// Gives a widget that reacts to a long press, such as [SelectableText], at
/// least the minimum tap-target height ([AppSizes.minTapTarget]), so it
/// passes the tap-target guidelines with any text size.
class MinTapHeight extends StatelessWidget {
  const MinTapHeight({super.key, required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context) {
    return ConstrainedBox(
      constraints: const BoxConstraints(minHeight: AppSizes.minTapTarget),
      child: child,
    );
  }
}
