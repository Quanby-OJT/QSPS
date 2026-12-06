import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/features/app_version/presentation/providers/version_gate_provider.dart';
import 'package:mobile/shared/widgets/app_button.dart';
import 'package:url_launcher/url_launcher.dart';
import 'package:mobile/shared/widgets/app_toast.dart';
import 'package:mobile/features/auth/presentation/widgets/auth_layout.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/shared/widgets/app_text.dart';

/// Opens a store address outside the app. Overridden in tests.
final storeLauncherProvider = Provider<Future<bool> Function(Uri)>(
  (ref) =>
      (uri) => launchUrl(uri, mode: LaunchMode.externalApplication),
);

/// Shown instead of the app when this build is older than the oldest one BOQ
/// allows (MOB-6). It cannot be dismissed: the only ways out are to update, or
/// to check again once BOQ has allowed this build.
class UpdateRequiredScreen extends ConsumerWidget {
  const UpdateRequiredScreen({super.key});

  Future<void> _openStore(
    BuildContext context,
    WidgetRef ref,
    String url,
  ) async {
    var opened = false;
    try {
      opened = await ref.read(storeLauncherProvider)(Uri.parse(url));
    } catch (_) {
      opened = false;
    }
    if (!opened) {
      // The screen stays (it cannot be left), so the context is still here.
      if (!context.mounted) return;
      AppToast.error(context, 'Could not open the store.');
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final theme = Theme.of(context);
    final storeUrl = ref.watch(versionGateProvider).storeUrl;

    return PopScope(
      canPop: false,
      child: Scaffold(
        body: SafeArea(
          child: Padding(
            padding: AuthStyles.padding(context),
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                const AuthHeroIcon(icon: Icons.system_update_alt),
                const SizedBox(height: AppSpacing.s24),
                AppText(
                  AppString.updateRequired,
                  style: AuthStyles.title(theme),
                  textAlign: TextAlign.center,
                ),
                const SizedBox(height: AppSpacing.s12),
                AppText(
                  AppString.thisVersionOfQspsIsNo,
                  style: AuthStyles.subtitle(theme),
                  textAlign: TextAlign.center,
                ),
                const SizedBox(height: 32),
                if (storeUrl != null)
                  AppButton(
                    onPressed: () => _openStore(context, ref, storeUrl),
                    child: const AppText(AppString.updateNow),
                  )
                else
                  AppText(
                    AppString.openTheAppStoreOnYour,
                    style: theme.textTheme.bodyMedium?.copyWith(
                      color: theme.colorScheme.onSurfaceVariant,
                    ),
                    textAlign: TextAlign.center,
                  ),
                const SizedBox(height: 12),
                AppTextButton(
                  onPressed: () =>
                      ref.read(versionGateProvider.notifier).recheck(),
                  child: const AppText(AppString.checkAgain),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
