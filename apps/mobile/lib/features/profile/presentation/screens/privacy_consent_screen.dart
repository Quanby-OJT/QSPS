import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/widgets/offline_banner.dart';
import 'package:mobile/core/constants/privacy_notice_constants.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/auth/presentation/utils/auth_error_message.dart';
import 'package:mobile/features/profile/presentation/providers/client_profile_provider.dart';
import 'package:mobile/shared/widgets/app_toast.dart';
import 'package:mobile/shared/widgets/app_button.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/shared/layout/app_layout.dart';
import 'package:mobile/shared/widgets/app_text.dart';

/// Asks a signed-in client to accept the current Privacy Notice (MOB-1, PRC-2b).
///
/// Shown when the server has no consent on record, or an older version of the
/// notice. Accepting records the version and the time, and the router moves on.
class PrivacyConsentScreen extends ConsumerStatefulWidget {
  const PrivacyConsentScreen({super.key});

  @override
  ConsumerState<PrivacyConsentScreen> createState() =>
      _PrivacyConsentScreenState();
}

class _PrivacyConsentScreenState extends ConsumerState<PrivacyConsentScreen> {
  bool _accepted = false;
  bool _saving = false;

  Future<void> _handleAccept() async {
    // Read-only offline mode (R023): saving needs the server.
    if (!ensureOnline(context)) return;
    if (!_accepted || _saving) return;

    setState(() => _saving = true);
    try {
      await ref.read(clientProfileProvider.notifier).acceptPrivacyNotice();
    } catch (error) {
      if (!mounted) return;
      AppToast.show(
        context,
        title: 'Could not save',
        message: authErrorMessage(error),
        type: AppToastType.error,
      );
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);

    return Scaffold(
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: contentPadding(context, vertical: AppSpacing.s24),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Icon(
                  Icons.privacy_tip_outlined,
                  size: 64,
                  color: theme.colorScheme.primary,
                ),
                const SizedBox(height: 32),
                AppText(
                  AppString.privacyNotice,
                  style: theme.textTheme.headlineMedium?.copyWith(
                    fontWeight: FontWeight.w600,
                    color: theme.colorScheme.onSurface.withValues(alpha: 0.9),
                    letterSpacing: -0.5,
                    height: 1.1,
                  ),
                  textAlign: TextAlign.center,
                ),
                const SizedBox(height: 16),
                Text(
                  PrivacyNoticeConstants.text,
                  style: theme.textTheme.bodyLarge?.copyWith(
                    color: theme.colorScheme.onSurface.withValues(alpha: 0.8),
                    height: 1.47,
                  ),
                ),
                const SizedBox(height: 16),
                CheckboxListTile(
                  value: _accepted,
                  onChanged: _saving
                      ? null
                      : (value) => setState(() => _accepted = value ?? false),
                  controlAffinity: ListTileControlAffinity.leading,
                  contentPadding: EdgeInsets.zero,
                  title: const AppText(AppString.iHaveReadAndAcceptThe),
                ),
                const SizedBox(height: 16),
                AppButton(
                  onPressed: _accepted && !_saving ? _handleAccept : null,
                  isLoading: _saving,
                  child: const AppText(AppString.acceptAndContinue),
                ),
                const SizedBox(height: 16),
                AppTextButton(
                  onPressed: () =>
                      ref.read(authStateProvider.notifier).signOut(),
                  child: const AppText(AppString.signOut),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
