import 'package:flutter/material.dart';
import 'package:mobile/core/theme/app_colors.dart';
import 'package:mobile/core/theme/app_styles.dart';

/// Whether the user asked the system for less motion ("Remove animations" on
/// Android, "Reduce Motion" on iOS).
bool reduceMotionOf(BuildContext context) =>
    MediaQuery.maybeDisableAnimationsOf(context) ?? false;

/// Hero tags shared by two screens, so both ends name the same element.
abstract final class AppHeroTags {
  /// A booking's QR code (Home card → booking details, booking done → Home).
  static String bookingQr(String referenceNumber) =>
      'booking-qr:$referenceNumber';

  /// An issued document's number (My Documents card → Document).
  static String document(int documentId) => 'document:$documentId';
}

/// A [Hero] that stays put when the user asked for less motion, and that
/// carries a transparent [Material] so text keeps its style in flight.
class AppHero extends StatelessWidget {
  const AppHero({super.key, required this.tag, required this.child});

  final Object tag;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    return HeroMode(
      enabled: !reduceMotionOf(context),
      child: Hero(
        tag: tag,
        child: Material(type: MaterialType.transparency, child: child),
      ),
    );
  }
}

/// Switches between the steps of a wizard with a short fade and slide.
///
/// [step] is the step's position in the wizard: a higher number than before
/// slides in from the end side (going on), a lower one from the start side
/// (going back). With less motion asked for, the step changes at once.
class AppStepSwitcher extends StatefulWidget {
  const AppStepSwitcher({super.key, required this.step, required this.child});

  final int step;
  final Widget child;

  @override
  State<AppStepSwitcher> createState() => _AppStepSwitcherState();
}

class _AppStepSwitcherState extends State<AppStepSwitcher> {
  static const _shift = 0.06;

  bool _forward = true;

  @override
  void didUpdateWidget(AppStepSwitcher oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.step != oldWidget.step) {
      _forward = widget.step > oldWidget.step;
    }
  }

  @override
  Widget build(BuildContext context) {
    final reduce = reduceMotionOf(context);
    final direction = Directionality.of(context) == TextDirection.rtl ? -1 : 1;
    final dx = (_forward ? _shift : -_shift) * direction;
    return AnimatedSwitcher(
      duration: reduce ? Duration.zero : AppMotion.durationStandard,
      switchInCurve: AppMotion.enterCurve,
      switchOutCurve: AppMotion.enterCurve.flipped,
      // The outgoing step is dropped at once, so the column never holds two
      // steps (one would push the other down while they cross-fade).
      layoutBuilder: (current, previous) => current ?? const SizedBox.shrink(),
      transitionBuilder: (child, animation) => FadeTransition(
        opacity: animation,
        child: SlideTransition(
          position: Tween<Offset>(
            begin: Offset(dx, 0),
            end: Offset.zero,
          ).animate(animation),
          child: child,
        ),
      ),
      child: KeyedSubtree(key: ValueKey<int>(widget.step), child: widget.child),
    );
  }
}

/// A check mark that pops in once, for "booked" and "paid" moments.
///
/// It grows from small to full size with a light overshoot. With less motion
/// asked for, it is simply shown.
class SuccessCheck extends StatefulWidget {
  const SuccessCheck({super.key, this.size = AppSizes.iconHero, this.label});

  final double size;

  /// Read by screen readers; null when the text next to it says it already.
  final String? label;

  @override
  State<SuccessCheck> createState() => _SuccessCheckState();
}

class _SuccessCheckState extends State<SuccessCheck>
    with SingleTickerProviderStateMixin {
  late final AnimationController _controller = AnimationController(
    vsync: this,
    duration: AppMotion.durationStandard * 2,
  );
  late final Animation<double> _scale = CurvedAnimation(
    parent: _controller,
    curve: Curves.easeOutBack,
  );
  late final Animation<double> _fade = CurvedAnimation(
    parent: _controller,
    curve: const Interval(0, 0.5, curve: Curves.easeOut),
  );
  bool _started = false;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_started) return;
    _started = true;
    if (reduceMotionOf(context)) {
      _controller.value = 1;
    } else {
      _controller.forward();
    }
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final tone = AppColors.of(context).tone(StatusTone.good);
    final icon = Icon(
      Icons.check_circle,
      size: widget.size,
      color: tone.solid,
      semanticLabel: widget.label,
    );
    return ExcludeSemantics(
      excluding: widget.label == null,
      child: FadeTransition(
        opacity: _fade,
        child: ScaleTransition(scale: _scale, child: icon),
      ),
    );
  }
}
