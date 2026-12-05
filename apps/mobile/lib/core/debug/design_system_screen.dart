import 'package:flutter/material.dart';
import 'package:mobile/core/theme/app_colors.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/core/theme/flex_theme_config.dart';
import 'package:mobile/shared/widgets/app_button.dart';
import 'package:mobile/shared/widgets/app_card.dart';
import 'package:mobile/shared/widgets/app_dialog.dart';
import 'package:mobile/shared/widgets/app_states.dart';
import 'package:mobile/shared/widgets/app_text_field.dart';
import 'package:mobile/shared/widgets/app_toast.dart';
import 'package:mobile/shared/widgets/section_header.dart';
import 'package:mobile/shared/widgets/status_chip.dart';
import 'package:mobile/shared/widgets/app_text.dart';

/// Debug-only gallery of every design-system component in light and dark.
/// Registered at `/design-system` in debug builds only.
///
/// Each section renders twice, once inside the light BOQ theme and once
/// inside the dark one, so both can be compared on one screen.
class DesignSystemScreen extends StatelessWidget {
  const DesignSystemScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return DefaultTabController(
      length: 2,
      child: Scaffold(
        appBar: AppBar(
          title: const AppText(AppString.designSystem),
          bottom: const TabBar(
            tabs: [
              Tab(text: 'Light'),
              Tab(text: 'Dark'),
            ],
          ),
        ),
        body: TabBarView(
          children: [
            Theme(
              data: FlexThemeConfig.light(),
              child: const DesignSystemGallery(),
            ),
            Theme(
              data: FlexThemeConfig.dark(),
              child: const DesignSystemGallery(),
            ),
          ],
        ),
      ),
    );
  }
}

/// The gallery itself, drawn in whatever theme surrounds it.
class DesignSystemGallery extends StatelessWidget {
  const DesignSystemGallery({super.key});

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return ColoredBox(
      color: theme.scaffoldBackgroundColor,
      child: ListView(
        padding: const EdgeInsets.all(AppSpacing.s16),
        children: [
          ...designSystemSections(context),
          const SizedBox(height: AppSpacing.s48),
        ],
      ),
    );
  }
}

/// The gallery's sections, so a test can find each heading.
List<Widget> designSystemSections(BuildContext context) {
  final theme = Theme.of(context);
  final scheme = theme.colorScheme;
  final colors = AppColors.of(context);
  return [
    const SectionHeader(title: 'Colour'),
    Wrap(
      spacing: AppSpacing.s8,
      runSpacing: AppSpacing.s8,
      children: [
        _Swatch('primary', scheme.primary, scheme.onPrimary),
        _Swatch('secondary', scheme.secondary, scheme.onSecondary),
        _Swatch('tertiary', scheme.tertiary, scheme.onTertiary),
        _Swatch('error', scheme.error, scheme.onError),
        _Swatch('surface', scheme.surface, scheme.onSurface),
        _Swatch('navy', colors.brandNavy, colors.onBrandNavy),
        _Swatch('gold', colors.brandGold, colors.onBrandGold),
        _Swatch('success', colors.success, colors.onSuccess),
        _Swatch('warning', colors.warning, colors.onWarning),
        _Swatch('danger', colors.danger, colors.onDanger),
        _Swatch('info', colors.info, colors.onInfo),
      ],
    ),
    const SectionHeader(title: 'Typography'),
    for (final (name, style) in <(String, TextStyle?)>[
      ('displaySmall', theme.textTheme.displaySmall),
      ('headlineMedium', theme.textTheme.headlineMedium),
      ('titleLarge', theme.textTheme.titleLarge),
      ('titleMedium', theme.textTheme.titleMedium),
      ('bodyLarge', theme.textTheme.bodyLarge),
      ('bodyMedium', theme.textTheme.bodyMedium),
      ('bodySmall', theme.textTheme.bodySmall),
      ('labelLarge', theme.textTheme.labelLarge),
      ('labelMedium', theme.textTheme.labelMedium),
    ])
      Padding(
        padding: const EdgeInsets.symmetric(vertical: AppSpacing.s2),
        child: Text('$name · Bureau of Quarantine', style: style),
      ),
    const SectionHeader(title: 'Status chips'),
    const Wrap(
      spacing: AppSpacing.s8,
      runSpacing: AppSpacing.s8,
      children: [
        StatusChip(label: 'Paid', tone: StatusTone.good),
        StatusChip(label: 'Valid', tone: StatusTone.good),
        StatusChip(label: 'Pending payment', tone: StatusTone.waiting),
        StatusChip(label: 'Cancelled', tone: StatusTone.bad),
        StatusChip(label: 'Revoked', tone: StatusTone.bad),
        StatusChip(label: 'For your information', tone: StatusTone.info),
        StatusChip(label: 'Draft', tone: StatusTone.neutral),
      ],
    ),
    const SectionHeader(title: 'Buttons'),
    AppButton(onPressed: () {}, child: const AppText(AppString.primary)),
    const SizedBox(height: AppSpacing.s8),
    AppButton(
      onPressed: () {},
      icon: Icons.qr_code_2,
      child: const AppText(AppString.primaryWithIcon),
    ),
    const SizedBox(height: AppSpacing.s8),
    AppButton(
      onPressed: () {},
      isSecondary: true,
      child: const AppText(AppString.secondary),
    ),
    const SizedBox(height: AppSpacing.s8),
    AppButton(
      onPressed: () {},
      isDestructive: true,
      child: const AppText(AppString.destructive),
    ),
    const SizedBox(height: AppSpacing.s8),
    const AppButton(onPressed: null, child: AppText(AppString.disabled)),
    const SizedBox(height: AppSpacing.s8),
    AppButton(
      onPressed: () {},
      isLoading: true,
      child: const AppText(AppString.loading),
    ),
    AppTextButton(onPressed: () {}, child: const AppText(AppString.textButton)),
    const SectionHeader(title: 'Card'),
    AppCard(
      padding: const EdgeInsets.all(AppSpacing.s16),
      onTap: () {},
      child: Row(
        children: [
          const Expanded(child: AppText(AppString.aTappableCard)),
          StatusChip(label: 'Paid', tone: StatusTone.good),
        ],
      ),
    ),
    const SectionHeader(title: 'Toasts'),
    for (final type in AppToastType.values)
      Padding(
        padding: const EdgeInsets.only(bottom: AppSpacing.s8),
        child: AppToastContent(
          type: type,
          title: switch (type) {
            AppToastType.success => 'Saved',
            AppToastType.error => 'Could not save',
            AppToastType.warning => 'Check your answers',
            AppToastType.info => 'Heads up',
          },
          message: 'AppToast.${type.name}(context, message)',
        ),
      ),
    const SectionHeader(title: 'Dialog'),
    AppDialogView(
      title: 'Sign out?',
      icon: Icons.logout,
      content: const AppText(AppString.appdialogConfirmContext),
      actions: [
        TextButton(onPressed: () {}, child: const AppText(AppString.cancel)),
        FilledButton(onPressed: () {}, child: const AppText(AppString.signOut)),
      ],
    ),
    const SectionHeader(title: 'Loading, empty and error'),
    const SkeletonCard(),
    const SizedBox(height: AppSpacing.s8),
    EmptyState(
      icon: Icons.receipt_long_outlined,
      title: 'No bookings yet',
      message: 'EmptyState: always with an action.',
      actionLabel: 'Book a service',
      onAction: () {},
    ),
    ErrorState(message: 'ErrorState: a specific reason.', onRetry: () {}),
    const SizedBox(height: AppSpacing.s8),
    ErrorState(
      message: 'ErrorState(compact: true) inside a card.',
      onRetry: () {},
      compact: true,
    ),
    const SectionHeader(title: 'Text field'),
    const AppTextField(
      labelText: 'Email',
      hintText: 'name@example.test',
      prefixIcon: Icon(Icons.email_outlined),
    ),
  ];
}

class _Swatch extends StatelessWidget {
  const _Swatch(this.name, this.color, this.onColor);

  final String name;
  final Color color;
  final Color onColor;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: 96,
      height: 56,
      alignment: Alignment.center,
      decoration: BoxDecoration(
        color: color,
        borderRadius: AppRadii.smallRadius,
        border: Border.all(color: Theme.of(context).colorScheme.outlineVariant),
      ),
      child: Text(
        name,
        style: Theme.of(
          context,
        ).textTheme.labelMedium?.copyWith(color: onColor),
      ),
    );
  }
}
