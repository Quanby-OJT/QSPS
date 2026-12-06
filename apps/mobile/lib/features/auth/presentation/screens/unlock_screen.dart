import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/features/auth/presentation/providers/app_lock_provider.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/shared/widgets/app_button.dart';
import 'package:mobile/features/auth/presentation/widgets/auth_layout.dart';
import 'package:mobile/shared/widgets/app_text.dart';

/// Shown when the app is reopened with a saved session and the user turned on
/// fingerprint / face unlock (MOB-1). The system prompt opens by itself; the
/// button asks again after a cancelled prompt, and signing out is always
/// possible so nobody is stuck behind a sensor that will not recognise them.
class UnlockScreen extends ConsumerStatefulWidget {
  const UnlockScreen({super.key});

  @override
  ConsumerState<UnlockScreen> createState() => _UnlockScreenState();
}

class _UnlockScreenState extends ConsumerState<UnlockScreen> {
  bool _busy = false;
  bool _failed = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _unlock());
  }

  Future<void> _unlock() async {
    if (_busy) return;
    setState(() {
      _busy = true;
      _failed = false;
    });

    final passed = await ref.read(appLockProvider.notifier).unlock();

    // On success the router has already opened the app and this screen is gone.
    if (!mounted) return;
    setState(() {
      _busy = false;
      _failed = !passed;
    });
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);

    return Scaffold(
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: AuthStyles.padding(context),
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                const AuthHeroIcon(icon: Icons.fingerprint),
                const SizedBox(height: 32),
                AppText(
                  AppString.qspsIsLocked,
                  style: AuthStyles.title(theme),
                  textAlign: TextAlign.center,
                ),
                const SizedBox(height: 8),
                Text(
                  _failed
                      ? 'That did not work. Try again, or sign out.'
                      : 'Use your fingerprint, face or screen lock to open '
                            'the app.',
                  style: theme.textTheme.bodyLarge?.copyWith(
                    color: _failed
                        ? theme.colorScheme.error
                        : theme.colorScheme.onSurfaceVariant,
                    height: 1.47,
                  ),
                  textAlign: TextAlign.center,
                ),
                const SizedBox(height: 48),
                AppButton(
                  onPressed: _busy ? null : _unlock,
                  isLoading: _busy,
                  child: const AppText(AppString.unlock),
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
