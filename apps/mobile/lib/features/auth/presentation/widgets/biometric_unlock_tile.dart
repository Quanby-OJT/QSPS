import 'package:awesome_snackbar_content/awesome_snackbar_content.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/features/auth/presentation/providers/app_lock_provider.dart';
import 'package:mobile/shared/utils/show_app_snack.dart';
import 'package:mobile/shared/widgets/section_header.dart';
import 'package:mobile/shared/widgets/settings_group.dart';

/// The Settings switch for fingerprint / face unlock (MOB-1).
///
/// Hidden on a device that cannot show the prompt, so the switch never
/// promises something the phone cannot do.
class BiometricUnlockTile extends ConsumerWidget {
  const BiometricUnlockTile({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final available = ref.watch(biometricAvailableProvider).value ?? false;
    if (!available) return const SizedBox.shrink();

    final enabledState = ref.watch(biometricEnabledProvider);
    final enabled = enabledState.value ?? false;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const SectionHeader(title: 'Security'),
        SettingsGroup(
          children: [
            SwitchListTile(
              secondary: const Icon(Icons.fingerprint),
              title: const Text('Unlock with fingerprint or face'),
              subtitle: const Text(
                'Ask for it when you open the app. Your screen lock works '
                'too.',
              ),
              value: enabled,
              onChanged: enabledState.isLoading
                  ? null
                  : (value) async {
                      final done = await ref
                          .read(biometricEnabledProvider.notifier)
                          .setEnabled(value);
                      if (!done && context.mounted) {
                        showAppSnack(
                          context,
                          title: 'Not turned on',
                          message: 'We could not confirm it was you.',
                          type: ContentType.warning,
                        );
                      }
                    },
            ),
          ],
        ),
        const SizedBox(height: 16),
      ],
    );
  }
}
