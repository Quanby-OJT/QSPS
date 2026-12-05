import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/theme/app_colors.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/home/data/demo_mode.dart';

/// Puts the demo-mode banner above every screen while the server runs in
/// demo mode. Used once, in `MaterialApp.router`'s `builder`.
///
/// The banner takes the status-bar inset itself, so the screen below it is
/// laid out as if the top of the display were the banner's bottom edge.
class DemoModeFrame extends ConsumerWidget {
  const DemoModeFrame({super.key, required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final status = ref.watch(demoModeProvider).value ?? DemoModeStatus.off;
    if (!status.enabled) return child;

    return Column(
      children: [
        DemoModeBanner(text: status.label),
        Expanded(
          child: MediaQuery.removePadding(
            context: context,
            removeTop: true,
            child: child,
          ),
        ),
      ],
    );
  }
}

/// A slim warning-coloured strip: "DEMO MODE: simulated payments and
/// messages". Colours come from [AppColors] so it reads in light and dark.
class DemoModeBanner extends StatelessWidget {
  const DemoModeBanner({
    super.key,
    this.text = DemoModeStatus.defaultBannerText,
  });

  final String text;

  @override
  Widget build(BuildContext context) {
    final colors = AppColors.of(context);
    final theme = Theme.of(context);
    final topInset = MediaQuery.paddingOf(context).top;

    return Semantics(
      container: true,
      liveRegion: true,
      label: text,
      excludeSemantics: true,
      child: Material(
        color: colors.warningContainer,
        child: Padding(
          padding: EdgeInsets.fromLTRB(
            AppSpacing.s16,
            topInset + AppSpacing.s4,
            AppSpacing.s16,
            AppSpacing.s4,
          ),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Icon(
                Icons.science_outlined,
                size: AppSizes.iconSmall,
                color: colors.onWarningContainer,
              ),
              const SizedBox(width: AppSpacing.s8),
              Flexible(
                child: Text(
                  text,
                  key: const ValueKey('demo-mode-banner-text'),
                  textAlign: TextAlign.center,
                  style: theme.textTheme.labelMedium?.copyWith(
                    color: colors.onWarningContainer,
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// A one-line note next to a texted code while the server is a demo: no real
/// SMS is sent, the code lands in the demo SMS inbox instead. Hidden when the
/// server is not a demo.
class DemoSmsHint extends ConsumerWidget {
  const DemoSmsHint({super.key});

  static const text = 'Demo: codes appear in the demo SMS inbox.';

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final status = ref.watch(demoModeProvider).value ?? DemoModeStatus.off;
    if (!status.enabled) return const SizedBox.shrink();

    final colors = AppColors.of(context);
    final theme = Theme.of(context);
    return Padding(
      padding: const EdgeInsets.only(top: AppSpacing.s8),
      child: DecoratedBox(
        decoration: BoxDecoration(
          color: colors.warningContainer,
          borderRadius: AppRadii.smallRadius,
        ),
        child: Padding(
          padding: const EdgeInsets.symmetric(
            horizontal: AppSpacing.s12,
            vertical: AppSpacing.s8,
          ),
          child: Row(
            children: [
              Icon(
                Icons.science_outlined,
                size: AppSizes.iconSmall,
                color: colors.onWarningContainer,
              ),
              const SizedBox(width: AppSpacing.s8),
              Expanded(
                child: Text(
                  text,
                  style: theme.textTheme.bodySmall?.copyWith(
                    color: colors.onWarningContainer,
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
