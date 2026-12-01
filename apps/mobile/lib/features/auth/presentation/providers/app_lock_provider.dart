import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/features/auth/data/biometric_authenticator.dart';
import 'package:mobile/features/auth/data/biometric_preference_store.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';

/// Where the app lock stands for a launch that restored a saved session.
enum AppLockPhase {
  /// Not evaluated yet.
  idle,

  /// Reading the user's choice.
  checking,

  /// The user turned unlock on: the app waits behind the lock screen.
  locked,

  /// Nothing in the way: the user passed the check, or never asked for it.
  unlocked,
}

/// The "unlock with fingerprint or face" gate (MOB-1).
///
/// The router starts it when the app opens with a session restored from the
/// device. A user who has just typed their password is never asked again, so
/// the lock only ever covers the reopen case.
class AppLockNotifier extends Notifier<AppLockPhase> {
  @override
  AppLockPhase build() => AppLockPhase.idle;

  /// Decides, once per launch, whether [userId]'s app opens behind the lock.
  Future<void> evaluate(String userId) async {
    if (state != AppLockPhase.idle) return;
    state = AppLockPhase.checking;

    try {
      final wanted = await ref
          .read(biometricPreferenceStoreProvider)
          .isEnabled(userId);
      // A device whose lock was removed since the switch was turned on cannot
      // show the prompt at all; locking would shut the user out for good.
      final possible =
          wanted &&
          await ref.read(biometricAuthenticatorProvider).isAvailable();
      state = possible ? AppLockPhase.locked : AppLockPhase.unlocked;
    } catch (_) {
      state = AppLockPhase.unlocked;
    }
  }

  /// Shows the system prompt. Opens the app when the user passes it.
  Future<bool> unlock() async {
    final passed = await ref
        .read(biometricAuthenticatorProvider)
        .authenticate(reason: 'Unlock QSPS');
    if (passed) state = AppLockPhase.unlocked;
    return passed;
  }
}

final appLockProvider = NotifierProvider<AppLockNotifier, AppLockPhase>(
  AppLockNotifier.new,
);

/// Whether this device can show the fingerprint / face / screen-lock prompt.
/// The Settings switch is hidden when it cannot.
final biometricAvailableProvider = FutureProvider<bool>((ref) {
  return ref.read(biometricAuthenticatorProvider).isAvailable();
});

/// The signed-in user's "unlock with fingerprint or face" choice.
class BiometricEnabledNotifier extends AsyncNotifier<bool> {
  @override
  Future<bool> build() async {
    final user = ref.watch(currentUserProvider);
    if (user == null) return false;
    return ref.read(biometricPreferenceStoreProvider).isEnabled(user.id);
  }

  /// Turns the lock on or off. Turning it on needs a passed prompt first, so
  /// nobody can switch on a lock they could not open. Returns false when the
  /// prompt was not passed and nothing changed.
  Future<bool> setEnabled(bool enabled) async {
    final user = ref.read(currentUserProvider);
    if (user == null) return false;

    if (enabled) {
      final passed = await ref
          .read(biometricAuthenticatorProvider)
          .authenticate(reason: 'Confirm to turn on unlock');
      if (!passed) return false;
    }

    await ref
        .read(biometricPreferenceStoreProvider)
        .setEnabled(user.id, enabled);
    state = AsyncData(enabled);
    return true;
  }
}

final biometricEnabledProvider =
    AsyncNotifierProvider<BiometricEnabledNotifier, bool>(
      BiometricEnabledNotifier.new,
    );
