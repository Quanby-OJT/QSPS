import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import '../../core/theme/app_styles.dart';

/// A rounded surface for grouping content. Pass [onTap] to make
/// the whole card a button: it then shows a ripple, can take keyboard focus,
/// gives a light haptic tick, and sinks slightly while pressed (not when the
/// system asks for reduced motion).
class AppCard extends StatefulWidget {
  final Widget child;
  final EdgeInsetsGeometry padding;
  final VoidCallback? onTap;
  final EdgeInsetsGeometry margin;

  /// What a screen reader says for a tappable card, in place of reading
  /// every text inside it. Leave null to read the content.
  final String? semanticLabel;

  const AppCard({
    super.key,
    required this.child,
    this.padding = EdgeInsets.zero,
    this.onTap,
    this.margin = EdgeInsets.zero,
    this.semanticLabel,
  });

  @override
  State<AppCard> createState() => _AppCardState();
}

class _AppCardState extends State<AppCard> {
  bool _isPressed = false;

  void _setPressed(bool value) {
    if (_isPressed != value) setState(() => _isPressed = value);
  }

  void _handleTap() {
    HapticFeedback.selectionClick();
    widget.onTap?.call();
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final isTappable = widget.onTap != null;
    final reduceMotion = MediaQuery.maybeDisableAnimationsOf(context) ?? false;

    Widget inner = Padding(padding: widget.padding, child: widget.child);
    if (isTappable) {
      inner = InkWell(
        onTap: _handleTap,
        onHighlightChanged: _setPressed,
        borderRadius: AppRadii.mediumRadius,
        child: inner,
      );
    }
    // Ripples of the card itself and of list tiles inside it paint here, on
    // top of the card colour, instead of on the page behind it.
    inner = Material(type: MaterialType.transparency, child: inner);

    Widget content = AnimatedContainer(
      duration: AppMotion.durationFast,
      curve: AppMotion.enterCurve,
      margin: widget.margin,
      decoration: BoxDecoration(
        color: theme.colorScheme.surfaceContainerLow,
        borderRadius: AppRadii.mediumRadius,
        border: Border.all(
          color: theme.colorScheme.outlineVariant.withValues(alpha: 0.5),
          width: 0.5,
        ),
        boxShadow: _isPressed
            ? []
            : [AppShadows.subtle(theme.colorScheme)], // Diffused shadow
      ),
      child: ClipRRect(borderRadius: AppRadii.mediumRadius, child: inner),
    );

    if (!isTappable) return content;

    if (!reduceMotion) {
      content = AnimatedScale(
        scale: _isPressed ? 0.98 : 1,
        duration: AppMotion.durationFast,
        curve: AppMotion.enterCurve,
        child: content,
      );
    }

    return Semantics(
      button: true,
      label: widget.semanticLabel,
      excludeSemantics: widget.semanticLabel != null,
      onTap: widget.semanticLabel != null ? _handleTap : null,
      child: content,
    );
  }
}
