import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/features/profile/account_routes.dart';
import 'package:mobile/features/profile/presentation/widgets/account_tile.dart';
import 'package:mobile/shared/widgets/section_header.dart';
import 'package:mobile/shared/widgets/settings_group.dart';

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
