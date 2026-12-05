import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/navigation/app_router.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/core/theme/theme_provider.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/auth/presentation/widgets/biometric_unlock_tile.dart';
import 'package:mobile/features/bookings/data/manila_time.dart';
import 'package:mobile/features/home/presentation/widgets/notification_settings_tile.dart';
import 'package:mobile/features/home/presentation/widgets/preview_features_tile.dart';
import 'package:mobile/features/onboarding/presentation/providers/onboarding_provider.dart';
import 'package:mobile/features/profile/presentation/screens/profile_screen.dart';
import 'package:mobile/features/push/presentation/widgets/push_settings_tile.dart';
import 'package:mobile/shared/layout/app_layout.dart';
import 'package:mobile/shared/widgets/app_card.dart';
import 'package:mobile/shared/widgets/app_dialog.dart';
import 'package:mobile/shared/widgets/app_toast.dart';
import 'package:mobile/shared/widgets/section_header.dart';
import 'package:mobile/shared/widgets/settings_group.dart';
import 'package:mobile/shared/widgets/app_text.dart';

/// Whether "Reset onboarding" is offered. A tool for testing the first-run
/// screens, so it never appears in a release build.
const bool showResetOnboarding = !kReleaseMode;

/// The Account tab: who is signed in, the Account screens (profile,
/// password, mobile number, two-step verification), appearance,
/// notifications, help, and signing out or deleting the account.
class AccountTab extends ConsumerWidget {
  const AccountTab({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final themeMode = ref.watch(themeModeProvider);
    final theme = Theme.of(context);
    final chevron = Icon(
      Icons.chevron_right,
      color: theme.colorScheme.onSurfaceVariant,
    );

    return Scaffold(
      appBar: AppBar(title: const AppText(AppString.account)),
      body: ListView(
        // The groups bring their own side margins; this only keeps them
        // from stretching across a tablet.
        padding: centeredPadding(context, vertical: AppSpacing.s8),
        children: [
          const _AccountHeader(),

          // WT-E's Account screens: edit profile, password, mobile number
          // and SMS, two-step verification (account_routes.dart).
          const AccountActions(),

          const SectionHeader(title: 'Appearance'),
          SettingsGroup(
            children: [
              RadioGroup<ThemeMode>(
                groupValue: themeMode,
                onChanged: (mode) {
                  if (mode != null) {
                    ref
                        .read(themeControllerProvider.notifier)
                        .setThemeMode(mode);
                  }
                },
                child: const Column(
                  children: [
                    RadioListTile<ThemeMode>(
                      title: AppText(AppString.system),
                      subtitle: AppText(AppString.followDeviceTheme),
                      value: ThemeMode.system,
                    ),
                    RadioListTile<ThemeMode>(
                      title: AppText(AppString.light),
                      value: ThemeMode.light,
                    ),
                    RadioListTile<ThemeMode>(
                      title: AppText(AppString.dark),
                      value: ThemeMode.dark,
                    ),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: AppSpacing.s8),

          // Shown only while notifications are off.
          const NotificationSettingsTile(),
          const PushSettingsTile(),

          // Shown only while the `mobile-preview` PostHog flag is on.
          const PreviewFeaturesTile(),

          // Shown only on a device that can ask for a fingerprint, face or
          // screen lock.
          const BiometricUnlockTile(),

          const SectionHeader(title: 'Support'),
          SettingsGroup(
            children: [
              ListTile(
                leading: const Icon(Icons.support_agent_outlined),
                title: const AppText(AppString.helpAndContact),
                subtitle: const AppText(AppString.phoneEmailAndServiceHours),
                trailing: chevron,
                onTap: () => context.push(AppRoutes.help),
              ),
              if (kDebugMode)
                ListTile(
                  leading: const Icon(Icons.palette_outlined),
                  title: const AppText(AppString.designSystem),
                  subtitle: const AppText(AppString.debugBuildsOnly),
                  trailing: chevron,
                  onTap: () => context.push(AppRoutes.designSystem),
                ),
              if (showResetOnboarding)
                ListTile(
                  leading: const Icon(Icons.replay_outlined),
                  title: const AppText(AppString.resetOnboarding),
                  subtitle: const AppText(AppString.testBuildsOnly),
                  trailing: chevron,
                  onTap: () async {
                    await ref
                        .read(onboardingStateProvider.notifier)
                        .resetOnboarding();
                    if (context.mounted) {
                      AppToast.success(
                        context,
                        'Restart the app to see onboarding again.',
                        title: 'Onboarding reset',
                      );
                    }
                  },
                ),
            ],
          ),

          const SectionHeader(title: 'Account'),
          SettingsGroup(
            children: [
              ListTile(
                leading: Icon(
                  Icons.person_remove_outlined,
                  color: theme.colorScheme.error,
                ),
                title: AppText(
                  AppString.deleteAccount,
                  style: TextStyle(color: theme.colorScheme.error),
                ),
                subtitle: const AppText(AppString.removeYourPersonalDetails),
                trailing: chevron,
                onTap: () => context.push(AppRoutes.deleteAccount),
              ),
              ListTile(
                leading: Icon(Icons.logout, color: theme.colorScheme.error),
                title: AppText(
                  AppString.signOut,
                  style: TextStyle(color: theme.colorScheme.error),
                ),
                onTap: () async {
                  final confirmed = await AppDialog.confirm(
                    context,
                    title: 'Sign out?',
                    message: 'You will need to sign in again.',
                    confirmLabel: 'Sign out',
                    destructive: true,
                    icon: Icons.logout,
                  );
                  if (confirmed) {
                    await ref.read(authStateProvider.notifier).signOut();
                    // The router has left this screen: show it app-wide.
                    AppToast.success(null, 'You have signed out.');
                  }
                },
              ),
            ],
          ),
          const SizedBox(height: AppSpacing.s24),
        ],
      ),
    );
  }
}

/// Who is signed in: name, email and the day the account was made.
class _AccountHeader extends ConsumerWidget {
  const _AccountHeader();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final user = ref.watch(currentUserProvider);
    final theme = Theme.of(context);
    final name = user?.name.trim() ?? '';
    final email = user?.email ?? '';
    final createdAt = user?.createdAt;

    return AppCard(
      margin: const EdgeInsets.all(AppSpacing.s16),
      padding: const EdgeInsets.all(AppSpacing.s20),
      child: Row(
        children: [
          ExcludeSemantics(
            child: CircleAvatar(
              radius: 28,
              backgroundColor: theme.colorScheme.primaryContainer,
              child: Text(
                name.isNotEmpty ? name[0].toUpperCase() : '?',
                style: theme.textTheme.titleLarge?.copyWith(
                  color: theme.colorScheme.onPrimaryContainer,
                ),
              ),
            ),
          ),
          const SizedBox(width: AppSpacing.s16),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  name.isEmpty ? 'Signed in' : name,
                  style: theme.textTheme.titleMedium?.copyWith(
                    fontWeight: FontWeight.w700,
                  ),
                ),
                if (email.isNotEmpty) ...[
                  const SizedBox(height: AppSpacing.s2),
                  Text(
                    email,
                    style: theme.textTheme.bodyMedium?.copyWith(
                      color: theme.colorScheme.onSurfaceVariant,
                    ),
                  ),
                ],
                if (createdAt != null) ...[
                  const SizedBox(height: AppSpacing.s2),
                  Text(
                    context.l10n.memberSince(
                      dateLabel(manilaDateKey(createdAt)),
                    ),
                    style: theme.textTheme.bodySmall?.copyWith(
                      color: theme.colorScheme.onSurfaceVariant,
                    ),
                  ),
                ],
              ],
            ),
          ),
        ],
      ),
    );
  }
}
