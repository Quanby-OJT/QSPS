import 'package:cookie_jar/cookie_jar.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

/// Keeps the cookie jar in the platform's secure storage (Android Keystore,
/// iOS Keychain) instead of a plain file (MOB-1).
///
/// The Better Auth session cookie lives in the jar. In a file under the app's
/// documents folder it sat unencrypted next to the app's other data; here it
/// is encrypted with a key the device guards. Every entry is stored under one
/// prefix so a single purge removes the whole jar.
class SecureCookieStorage implements Storage {
  SecureCookieStorage([FlutterSecureStorage? storage])
    : _storage = storage ?? const FlutterSecureStorage();

  static const _prefix = 'cookie_jar:';

  final FlutterSecureStorage _storage;

  String _key(String key) => '$_prefix$key';

  @override
  Future<void> init(bool persistSession, bool ignoreExpires) async {}

  @override
  Future<String?> read(String key) => _storage.read(key: _key(key));

  @override
  Future<void> write(String key, String value) =>
      _storage.write(key: _key(key), value: value);

  @override
  Future<void> delete(String key) => _storage.delete(key: _key(key));

  /// Removes every jar entry, not only the [keys] named: a purge on sign-out
  /// must leave no cookie behind.
  @override
  Future<void> deleteAll(List<String> keys) async {
    final all = await _storage.readAll();
    for (final key
        in all.keys.where((key) => key.startsWith(_prefix)).toList()) {
      await _storage.delete(key: key);
    }
  }
}
