import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

/// Remembers, per account, whether the user turned on "unlock with fingerprint
/// or face" (MOB-1).
///
/// One key per user id, so a second person who signs in on the same device
/// never inherits the first person's choice.
class BiometricPreferenceStore {
  BiometricPreferenceStore([FlutterSecureStorage? storage])
    : _storage = storage ?? const FlutterSecureStorage();

  final FlutterSecureStorage _storage;

  String _key(String userId) => 'biometric_unlock_$userId';

  Future<bool> isEnabled(String userId) async {
    return await _storage.read(key: _key(userId)) == 'true';
  }

  Future<void> setEnabled(String userId, bool enabled) {
    return enabled
        ? _storage.write(key: _key(userId), value: 'true')
        : _storage.delete(key: _key(userId));
  }
}

final biometricPreferenceStoreProvider = Provider<BiometricPreferenceStore>((
  ref,
) {
  return BiometricPreferenceStore();
});
