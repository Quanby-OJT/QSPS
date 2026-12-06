import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:introduction_screen/introduction_screen.dart';
import 'package:mobile/core/theme/app_colors.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/onboarding/presentation/providers/onboarding_provider.dart';
import 'package:mobile/shared/widgets/brand_logo.dart';
import 'package:mobile/shared/widgets/app_text.dart';

/// One onboarding page: what the app does, in the order a client does it.
@immutable
class OnboardingPageContent {
  const OnboardingPageContent({
    required this.icon,
    required this.title,
    required this.body,
  });

  final IconData icon;
  final String title;
  final String body;
}

/// First-run introduction: book, pay, get the certificate, verify.
///
/// The copy is a draft for BOQ review.
class OnboardingScreen extends ConsumerWidget {
  const OnboardingScreen({super.key});

  /// The pages, in order. Public so tests and reviewers can read the copy.
  static const pages = <OnboardingPageContent>[
    OnboardingPageContent(
      icon: Icons.event_available_outlined,
      title: 'Book a quarantine service',
      body:
          'Choose the service you need, a BOQ office and a time that suits '
          'you. Your booking gets a Reference Number and a QR code.',
    ),
    OnboardingPageContent(
      icon: Icons.payments_outlined,
      title: 'Pay online or at the office',
      body:
          'Pay for your booking in the app, or choose to pay at the BOQ '
          'cashier. Your e-Receipt is kept in the app.',
    ),
    OnboardingPageContent(
      icon: Icons.workspace_premium_outlined,
      title: 'Get your certificate',
      body:
          'After your visit, the certificates and permits issued to you '
          'appear in My Documents, ready to show or save as a PDF.',
    ),
    OnboardingPageContent(
      icon: Icons.qr_code_scanner,
      title: 'Verify a document',
      body:
          'Scan the QR code on a BOQ certificate or e-Receipt to check that '
          'it is genuine.',
    ),
  ];

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    void finish() =>
        ref.read(onboardingStateProvider.notifier).completeOnboarding();

    return IntroductionScreen(
      globalBackgroundColor: theme.scaffoldBackgroundColor,
      globalHeader: const SafeArea(
        child: Padding(
          padding: EdgeInsets.only(top: AppSpacing.s16),
          child: _BrandHeader(),
        ),
      ),
      pages: [
        for (final (index, page) in pages.indexed)
          _buildPage(context, page, index),
      ],
      showSkipButton: true,
      skip: AppText(
        AppString.skip,
        style: theme.textTheme.labelLarge?.copyWith(
          color: scheme.onSurfaceVariant,
          fontWeight: FontWeight.w600,
        ),
      ),
      next: Semantics(
        label: 'Next',
        child: Container(
          padding: const EdgeInsets.all(AppSpacing.s12),
          decoration: BoxDecoration(
            color: scheme.primaryContainer,
            shape: BoxShape.circle,
          ),
          child: Icon(
            Icons.arrow_forward,
            color: scheme.onPrimaryContainer,
            size: AppSizes.iconSmall + 2,
          ),
        ),
      ),
      done: Container(
        padding: const EdgeInsets.symmetric(
          horizontal: AppSpacing.s16,
          vertical: AppSpacing.s8 + AppSpacing.s2,
        ),
        decoration: BoxDecoration(
          color: scheme.primary,
          borderRadius: AppRadii.pillRadius,
        ),
        child: AppText(
          AppString.getStarted,
          style: theme.textTheme.labelLarge?.copyWith(
            color: scheme.onPrimary,
            fontWeight: FontWeight.w700,
          ),
        ),
      ),
      onDone: finish,
      onSkip: finish,
      dotsDecorator: DotsDecorator(
        size: const Size.square(8.0),
        activeSize: const Size(24.0, 8.0),
        activeColor: scheme.primary,
        color: scheme.outlineVariant,
        activeShape: RoundedRectangleBorder(borderRadius: AppRadii.pillRadius),
        shape: RoundedRectangleBorder(borderRadius: AppRadii.pillRadius),
        spacing: const EdgeInsets.symmetric(horizontal: AppSpacing.s4),
      ),
      isProgressTap: false,
      curve: AppMotion.enterCurve,
      controlsPadding: const EdgeInsets.fromLTRB(
        AppSpacing.s24,
        0,
        AppSpacing.s24,
        AppSpacing.s24,
      ),
    );
  }

  PageViewModel _buildPage(
    BuildContext context,
    OnboardingPageContent page,
    int index,
  ) {
    final theme = Theme.of(context);
    return PageViewModel(
      titleWidget: Padding(
        padding: const EdgeInsets.only(top: AppSpacing.s32),
        child: Column(
          children: [
            Text(
              context.l10n.stepOf2(index + 1, pages.length),
              style: theme.textTheme.labelLarge?.copyWith(
                color: theme.colorScheme.primary,
                fontWeight: FontWeight.w700,
              ),
            ),
            const SizedBox(height: AppSpacing.s8),
            Text(
              page.title,
              textAlign: TextAlign.center,
              style: theme.textTheme.headlineMedium?.copyWith(
                fontWeight: FontWeight.w700,
                color: theme.colorScheme.onSurface,
                height: 1.15,
              ),
            ),
          ],
        ),
      ),
      bodyWidget: Padding(
        padding: const EdgeInsets.symmetric(
          horizontal: AppSpacing.s24,
          vertical: AppSpacing.s16,
        ),
        child: Text(
          page.body,
          textAlign: TextAlign.center,
          style: theme.textTheme.bodyLarge?.copyWith(
            color: theme.colorScheme.onSurfaceVariant,
            height: 1.45,
          ),
        ),
      ),
      image: _Illustration(icon: page.icon),
      decoration: const PageDecoration(
        imagePadding: EdgeInsets.zero,
        bodyPadding: EdgeInsets.symmetric(horizontal: AppSpacing.s8),
        titlePadding: EdgeInsets.zero,
        bodyAlignment: Alignment.center,
        imageAlignment: Alignment.center,
      ),
    );
  }
}

/// BOQ logo and name above every page.
class _BrandHeader extends StatelessWidget {
  const _BrandHeader();

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Row(
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        const BrandLogo(size: 32),
        const SizedBox(width: AppSpacing.s8),
        AppText(
          AppString.bureauOfQuarantine,
          style: theme.textTheme.titleSmall?.copyWith(
            fontWeight: FontWeight.w700,
            color: theme.colorScheme.onSurface,
          ),
        ),
      ],
    );
  }
}

/// Concentric BOQ-coloured circles with the page's icon and a gold ring.
class _Illustration extends StatelessWidget {
  const _Illustration({required this.icon});

  final IconData icon;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final colors = AppColors.of(context);
    return Center(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          // Flexible, not a fixed box: on a short viewport the art would
          // overflow the slot the carousel gives it.
          const Flexible(child: SizedBox(height: 64)),
          ExcludeSemantics(
            child: Container(
              width: 180,
              height: 180,
              decoration: BoxDecoration(
                color: scheme.primaryContainer.withValues(alpha: 0.45),
                shape: BoxShape.circle,
              ),
              child: Center(
                child: Container(
                  width: 120,
                  height: 120,
                  decoration: BoxDecoration(
                    color: scheme.primary,
                    shape: BoxShape.circle,
                    border: Border.all(color: colors.brandGold, width: 4),
                  ),
                  child: Icon(
                    icon,
                    size: AppSizes.iconLarge + 8,
                    color: scheme.onPrimary,
                  ),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}
