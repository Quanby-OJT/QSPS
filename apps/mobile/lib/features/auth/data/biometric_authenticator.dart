import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:local_auth/local_auth.dart';

/// The device's fingerprint / face / screen-lock check, behind a small
/// interface so the rest of the app (and its tests) never touch the plugin.
class BiometricAuthenticator {
  BiometricAuthenticator([LocalAuthentication? auth])
    : _auth = auth ?? LocalAuthentication();

  final LocalAuthentication _auth;

  /// Whether the device can ask for a fingerprint, a face, or the screen lock.
  Future<bool> isAvailable() async {
    try {
      return await _auth.isDeviceSupported();
    } catch (_) {
      return false;
    }
  }

  /// Shows the system prompt. True only when the user passed it.
  ///
  /// Biometrics come first; the device PIN, pattern or password is the
  /// fallback the system offers when the sensor does not recognise the user.
  /// A cancelled or failed prompt, or a device without any lock, is `false`.
  Future<bool> authenticate({required String reason}) async {
    try {
      return await _auth.authenticate(
        localizedReason: reason,
        persistAcrossBackgrounding: true,
      );
    } on LocalAuthException {
      return false;
    }
  }
}

final biometricAuthenticatorProvider = Provider<BiometricAuthenticator>((ref) {
  return BiometricAuthenticator();
});
