import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/widgets/offline_banner.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/auth/data/two_factor_repository.dart';
import 'package:mobile/features/profile/account_routes.dart';
import 'package:mobile/features/profile/data/account_failure.dart';
import 'package:mobile/features/profile/data/account_repository.dart';
import 'package:mobile/features/profile/data/sms_settings.dart';
import 'package:mobile/features/profile/presentation/providers/sms_settings_provider.dart';
import 'package:mobile/features/profile/presentation/widgets/account_tile.dart';
import 'package:mobile/features/profile/presentation/widgets/password_prompt.dart';
import 'package:mobile/features/profile/presentation/widgets/recovery_codes_view.dart';
import 'package:mobile/shared/widgets/app_button.dart';
import 'package:mobile/shared/widgets/app_card.dart';
import 'package:mobile/shared/widgets/app_dialog.dart';
import 'package:mobile/shared/widgets/app_states.dart';
import 'package:mobile/shared/widgets/app_toast.dart';
import 'package:mobile/shared/widgets/section_header.dart';
import 'package:mobile/shared/widgets/settings_group.dart';
import 'package:mobile/shared/widgets/status_chip.dart';
import 'package:mobile/shared/widgets/app_text.dart';

/// Sign-in security: two-step verification on or off, new recovery codes,
/// where one-time sign-in codes go (email or SMS), and the password.
class SecurityScreen extends ConsumerStatefulWidget {
  const SecurityScreen({super.key});

  @override
  ConsumerState<SecurityScreen> createState() => _SecurityScreenState();
}

class _SecurityScreenState extends ConsumerState<SecurityScreen> {
  bool _busy = false;

  Future<void> _run(Future<void> Function() action) async {
    if (_busy) return;
    setState(() => _busy = true);
    try {
      await action();
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _setUp() async {
    // Read-only offline mode (R023): saving needs the server.
    if (!ensureOnline(context)) return;
    final turnedOn = await context.push<bool>(AccountRoutes.authenticatorSetup);
    if (turnedOn == true && mounted) {
      await ref.read(smsSettingsProvider.notifier).refresh();
    }
  }

  Future<void> _turnOff() async {
    // Read-only offline mode (R023): saving needs the server.
    if (!ensureOnline(context)) return;
    final password = await askForPassword(
      context,
      title: 'Turn off two-step verification?',
      message:
          'Without it, your password alone opens your account. Enter your '
          'password to turn it off.',
      confirmLabel: 'Turn off',
      destructive: true,
    );
    if (password == null || !mounted) return;

    await _run(() async {
      try {
        await ref.read(twoFactorRepositoryProvider).disable(password);
        if (!mounted) return;
        AppToast.success(context, 'Two-step verification is off.');
        await ref.read(smsSettingsProvider.notifier).refresh();
      } catch (error) {
        if (!mounted) return;
        AppToast.error(
          context,
          twoFactorSettingsFailure(error).message,
          title: 'Not turned off',
        );
      }
    });
  }

  Future<void> _newRecoveryCodes() async {
    // Read-only offline mode (R023): saving needs the server.
    if (!ensureOnline(context)) return;
    final password = await askForPassword(
      context,
      title: 'Get new recovery codes?',
      message:
          'New codes replace the old ones. Codes you saved before stop '
          'working. Enter your password to continue.',
      confirmLabel: 'Get new codes',
    );
    if (password == null || !mounted) return;

    await _run(() async {
      try {
        final codes = await ref
            .read(twoFactorRepositoryProvider)
            .regenerateRecoveryCodes(password);
        if (!mounted) return;
        await AppDialog.info(
          context,
          title: 'Your new recovery codes',
          icon: Icons.key_outlined,
          closeLabel: 'I saved them',
          content: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const AppText(AppString.saveTheseCodesNowTheyWill),
              const SizedBox(height: AppSpacing.s16),
              RecoveryCodesView(codes: codes),
            ],
          ),
        );
      } catch (error) {
        if (!mounted) return;
        AppToast.error(
          context,
          twoFactorSettingsFailure(error).message,
          title: 'No new codes',
        );
      }
    });
  }

  Future<void> _chooseChannel(
    SmsSettings settings,
    SignInCodeChannel channel,
  ) async {
    if (channel == settings.signInCodeChannel) return;
    if (!ensureOnline(context)) return;
    final password = await askForPassword(
      context,
      title: 'Confirm your password',
      message: channel == SignInCodeChannel.sms
          ? 'Sign-in codes will be sent by text message to your verified '
                'mobile number.'
          : 'Sign-in codes will be sent to your email address.',
      confirmLabel: 'Save',
    );
    if (password == null || !mounted) return;

    await _run(() async {
      try {
        final saved = await ref
            .read(accountRepositoryProvider)
            .updateSmsPreferences(
              smsNotificationsEnabled: settings.smsNotificationsEnabled,
              signInCodeChannel: channel,
              password: password,
            );
        ref.read(smsSettingsProvider.notifier).replace(saved);
        if (!mounted) return;
        AppToast.success(
          context,
          channel == SignInCodeChannel.sms
              ? 'Sign-in codes will come by text message.'
              : 'Sign-in codes will come by email.',
        );
      } catch (error) {
        if (!mounted) return;
        AppToast.error(
          context,
          accountFailureFrom(error).message,
          title: 'Not saved',
        );
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    final state = ref.watch(smsSettingsProvider);

    return Scaffold(
      appBar: AppBar(title: const AppText(AppString.security)),
      body: SafeArea(
        child: switch (state) {
          AsyncData(:final value) => _content(context, value),
          AsyncError(:final error) => ErrorState(
            title: 'Could not load your security settings',
            message: accountFailureFrom(error).message,
            onRetry: () => ref.invalidate(smsSettingsProvider),
          ),
          _ => const AppSkeletonList(
            semanticLabel: 'Loading security settings',
            itemCount: 3,
          ),
        },
      ),
    );
  }

  Widget _content(BuildContext context, SmsSettings settings) {
    final theme = Theme.of(context);
    final on = settings.twoFactorEnabled;

    return Center(
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: AppSizes.maxContentWidth),
        child: AppRefreshList(
          onRefresh: () => ref.read(smsSettingsProvider.notifier).refresh(),
          padding: const EdgeInsets.symmetric(vertical: AppSpacing.s16),
          children: [
            const SectionHeader(title: 'Two-step verification'),
            AppCard(
              margin: const EdgeInsets.symmetric(
                horizontal: AppSpacing.s16,
                vertical: AppSpacing.s8,
              ),
              padding: const EdgeInsets.all(AppSpacing.s16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Row(
                    children: [
                      Expanded(
                        child: AppText(
                          AppString.authenticatorApp,
                          style: theme.textTheme.titleMedium?.copyWith(
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                      ),
                      StatusChip(
                        label: on ? 'On' : 'Off',
                        tone: on ? StatusTone.good : StatusTone.neutral,
                        icon: on ? Icons.check : null,
                      ),
                    ],
                  ),
                  const SizedBox(height: AppSpacing.s8),
                  Text(
                    on
                        ? 'After your password, you enter a code from your '
                              'authenticator app, a one-time code, or a '
                              'recovery code.'
                        : 'Add a second step after your password, so a '
                              'stolen password alone cannot open your '
                              'account.',
                    style: theme.textTheme.bodyMedium?.copyWith(
                      color: theme.colorScheme.onSurfaceVariant,
                    ),
                  ),
                  const SizedBox(height: AppSpacing.s16),
                  if (!on)
                    AppButton(
                      onPressed: _busy ? null : _setUp,
                      icon: Icons.phonelink_lock_outlined,
                      child: const AppText(AppString.setUpAuthenticatorApp),
                    )
                  else ...[
                    AppButton(
                      onPressed: _busy ? null : _newRecoveryCodes,
                      isSecondary: true,
                      icon: Icons.key_outlined,
                      child: const AppText(AppString.getNewRecoveryCodes),
                    ),
                    const SizedBox(height: AppSpacing.s12),
                    AppButton(
                      onPressed: _busy ? null : _turnOff,
                      isDestructive: true,
                      child: const AppText(AppString.turnOff),
                    ),
                  ],
                ],
              ),
            ),
            const SizedBox(height: AppSpacing.s8),
            const SectionHeader(title: 'One-time sign-in codes'),
            _ChannelGroup(
              settings: settings,
              enabled: !_busy,
              onChoose: (channel) => _chooseChannel(settings, channel),
            ),
            if (!settings.isMobileVerified)
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: AppSpacing.s16),
                child: Align(
                  alignment: Alignment.centerLeft,
                  child: AppTextButton(
                    onPressed: () async {
                      await context.push(AccountRoutes.mobile);
                      if (mounted) {
                        await ref.read(smsSettingsProvider.notifier).refresh();
                      }
                    },
                    child: const AppText(AppString.verifyMobileNumber),
                  ),
                ),
              ),
            const SizedBox(height: AppSpacing.s8),
            const SectionHeader(title: 'Password'),
            SettingsGroup(
              children: [
                AccountTile(
                  leading: Icon(
                    Icons.password_outlined,
                    color: theme.colorScheme.primary,
                  ),
                  title: const AppText(AppString.changePassword),
                  trailing: Icon(
                    Icons.chevron_right,
                    color: theme.colorScheme.onSurfaceVariant,
                  ),
                  onTap: () => context.push(AccountRoutes.changePassword),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

/// Email or SMS for one-time sign-in codes. SMS is offered only when the
/// account can use it: a verified mobile number and two-step verification on.
class _ChannelGroup extends StatelessWidget {
  const _ChannelGroup({
    required this.settings,
    required this.enabled,
    required this.onChoose,
  });

  final SmsSettings settings;
  final bool enabled;
  final ValueChanged<SignInCodeChannel> onChoose;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final current = settings.signInCodeChannel;
    final smsAvailable = settings.canUseSmsCodes;

    Widget tile({
      required SignInCodeChannel channel,
      required IconData icon,
      required String title,
      required String subtitle,
      required bool available,
    }) {
      final selected = current == channel;
      return Semantics(
        selected: selected,
        inMutuallyExclusiveGroup: true,
        child: AccountTile(
          enabled: enabled && available,
          leading: Icon(icon, color: theme.colorScheme.primary),
          title: Text(title),
          subtitle: Text(subtitle),
          trailing: selected
              ? Icon(Icons.check_circle, color: theme.colorScheme.primary)
              : null,
          onTap: selected ? null : () => onChoose(channel),
        ),
      );
    }

    final String smsSubtitle;
    if (!settings.isMobileVerified) {
      smsSubtitle = 'Verify your mobile number first.';
    } else if (!settings.twoFactorEnabled) {
      smsSubtitle = 'Turn on two-step verification first.';
    } else {
      smsSubtitle = 'To your verified mobile number.';
    }

    return SettingsGroup(
      children: [
        tile(
          channel: SignInCodeChannel.email,
          icon: Icons.email_outlined,
          title: 'Email',
          subtitle: 'To the email address on your account.',
          available: true,
        ),
        tile(
          channel: SignInCodeChannel.sms,
          icon: Icons.sms_outlined,
          title: 'Text message (SMS)',
          subtitle: smsSubtitle,
          available: smsAvailable,
        ),
      ],
    );
  }
}
