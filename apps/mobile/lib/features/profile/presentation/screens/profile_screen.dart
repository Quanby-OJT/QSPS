import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/core/widgets/tour_item.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/profile/account_routes.dart';
import 'package:mobile/features/profile/presentation/providers/client_profile_provider.dart';
import 'package:mobile/features/profile/presentation/widgets/account_tile.dart';
import 'package:mobile/shared/widgets/app_card.dart';
import 'package:mobile/shared/widgets/section_header.dart';
import 'package:mobile/shared/widgets/settings_group.dart';

class ProfileScreen extends ConsumerWidget {
  const ProfileScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final user = ref.watch(currentUserProvider);
    final theme = Theme.of(context);
    // The saved profile name is newer than the session's after an edit.
    final savedName = ref.watch(clientProfileProvider).value?.name ?? '';
    final name = savedName.isNotEmpty ? savedName : (user?.name ?? '');

    return Scaffold(
      appBar: AppBar(
        title: TourItem(
          tabIndex: 1,
          order: 0,
          title: 'Your Profile',
          description: 'View and manage your account details here.',
          child: const Text('Profile'),
        ),
      ),
      body: ListView(
        padding: const EdgeInsets.symmetric(vertical: 16),
        children: [
          // Avatar + name header
          TourItem(
            tabIndex: 1,
            order: 1,
            title: 'Profile Picture',
            description:
                'Your avatar is generated from your name initial. '
                'Tap to customize in a future update.',
            child: AppCard(
              margin: const EdgeInsets.symmetric(horizontal: 16),
              padding: const EdgeInsets.symmetric(vertical: 24),
              child: Column(
                children: [
                  CircleAvatar(
                    radius: 48,
                    backgroundColor: theme.colorScheme.primaryContainer,
                    backgroundImage: user?.image != null
                        ? NetworkImage(user!.image!)
                        : null,
                    child: user?.image == null
                        ? Text(
                            name.isNotEmpty ? name[0].toUpperCase() : '?',
                            style: theme.textTheme.headlineLarge?.copyWith(
                              color: theme.colorScheme.onPrimaryContainer,
                            ),
                          )
                        : null,
                  ),
                  const SizedBox(height: 16),
                  Text(
                    name.isNotEmpty ? name : 'Unknown',
                    style: theme.textTheme.headlineMedium?.copyWith(
                      fontWeight: FontWeight.w600,
                      color: theme.colorScheme.onSurface.withValues(alpha: 0.9),
                      letterSpacing: -0.5,
                      height: 1.1,
                    ),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    user?.email ?? '',
                    style: theme.textTheme.bodyLarge?.copyWith(
                      color: theme.colorScheme.onSurface.withValues(alpha: 0.6),
                      height: 1.47,
                    ),
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 16),

          // Account details section
          TourItem(
            tabIndex: 1,
            order: 2,
            title: 'Account Details',
            description: 'View your account information at a glance.',
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const SectionHeader(title: 'Account Information'),
                SettingsGroup(
                  children: [
                    ListTile(
                      leading: Icon(
                        Icons.badge_outlined,
                        color: theme.colorScheme.primary,
                      ),
                      title: const Text('User ID'),
                      subtitle: Text(
                        user?.id ?? '—',
                        style: theme.textTheme.bodySmall?.copyWith(
                          fontFamily: 'monospace',
                          color: theme.colorScheme.onSurfaceVariant,
                        ),
                      ),
                    ),
                    ListTile(
                      leading: Icon(
                        Icons.email_outlined,
                        color: theme.colorScheme.primary,
                      ),
                      title: const Text('Email'),
                      subtitle: Text(user?.email ?? '—'),
                      trailing: user?.emailVerified == true
                          ? Chip(
                              label: const Text('Verified'),
                              avatar: Icon(
                                Icons.check_circle,
                                size: 16,
                                color: theme.colorScheme.primary,
                              ),
                              backgroundColor:
                                  theme.colorScheme.primaryContainer,
                              side: BorderSide.none,
                              labelStyle: theme.textTheme.labelSmall?.copyWith(
                                color: theme.colorScheme.onPrimaryContainer,
                              ),
                            )
                          : Chip(
                              label: const Text('Unverified'),
                              backgroundColor: theme.colorScheme.errorContainer,
                              side: BorderSide.none,
                              labelStyle: theme.textTheme.labelSmall?.copyWith(
                                color: theme.colorScheme.onErrorContainer,
                              ),
                            ),
                    ),
                    ListTile(
                      leading: Icon(
                        Icons.calendar_today_outlined,
                        color: theme.colorScheme.primary,
                      ),
                      title: const Text('Member Since'),
                      subtitle: Text(
                        user?.createdAt != null
                            ? _formatDate(user!.createdAt!)
                            : '—',
                      ),
                    ),
                    if (user?.updatedAt != null)
                      ListTile(
                        leading: Icon(
                          Icons.update_outlined,
                          color: theme.colorScheme.primary,
                        ),
                        title: const Text('Last Updated'),
                        subtitle: Text(_formatDate(user!.updatedAt!)),
                      ),
                  ],
                ),
              ],
            ),
          ),
          const SizedBox(height: AppSpacing.s8),
          const AccountActions(),
        ],
      ),
    );
  }

  String _formatDate(DateTime date) {
    return '${date.year}-${date.month.toString().padLeft(2, '0')}-${date.day.toString().padLeft(2, '0')}';
  }
}

/// The ways into the Account screens: profile details, password, mobile
/// number and SMS, and sign-in security.
class AccountActions extends StatelessWidget {
  const AccountActions({super.key});

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);

    Widget entry({
      required IconData icon,
      required String title,
      required String subtitle,
      required String route,
    }) => AccountTile(
      leading: Icon(icon, color: theme.colorScheme.primary),
      title: Text(title),
      subtitle: Text(subtitle),
      trailing: Icon(
        Icons.chevron_right,
        color: theme.colorScheme.onSurfaceVariant,
      ),
      onTap: () => context.push(route),
    );

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const SectionHeader(title: 'Account and security'),
        SettingsGroup(
          children: [
            entry(
              icon: Icons.edit_outlined,
              title: 'Edit profile',
              subtitle: 'Name, mobile number, birth date, nationality, gender',
              route: AccountRoutes.editProfile,
            ),
            entry(
              icon: Icons.password_outlined,
              title: 'Change password',
              subtitle: 'Other devices are signed out when you change it',
              route: AccountRoutes.changePassword,
            ),
            entry(
              icon: Icons.sms_outlined,
              title: 'Mobile number and SMS',
              subtitle: 'Verify your number, SMS notifications',
              route: AccountRoutes.mobile,
            ),
            entry(
              icon: Icons.shield_outlined,
              title: 'Two-step verification',
              subtitle: 'Authenticator app, recovery codes, sign-in codes',
              route: AccountRoutes.security,
            ),
          ],
        ),
      ],
    );
  }
}
