import 'package:cookie_jar/cookie_jar.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/services/api/secure_cookie_storage.dart';

/// The session cookie must survive a restart and must be gone after sign-out.
/// Both are exercised on a real [PersistCookieJar] over the secure storage.
void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  final uri = Uri.parse('http://10.0.2.2:3000/api/v1/auth/get-session');

  setUp(() {
    FlutterSecureStorage.setMockInitialValues({});
  });

  Cookie sessionCookie() =>
      Cookie('better-auth.session_token', 'token-value')..maxAge = 3600;

  test('a new jar over the same storage still has the cookie', () async {
    final first = PersistCookieJar(storage: SecureCookieStorage());
    await first.saveFromResponse(uri, [sessionCookie()]);

    // A new jar stands for the app being closed and opened again.
    final second = PersistCookieJar(storage: SecureCookieStorage());
    final cookies = await second.loadForRequest(uri);

    expect(cookies.map((cookie) => cookie.name), ['better-auth.session_token']);
    expect(cookies.single.value, 'token-value');
  });

  test('the cookie is stored in secure storage, under one prefix', () async {
    final jar = PersistCookieJar(storage: SecureCookieStorage());
    await jar.saveFromResponse(uri, [sessionCookie()]);

    final stored = await const FlutterSecureStorage().readAll();

    expect(stored, isNotEmpty);
    expect(stored.keys.every((key) => key.startsWith('cookie_jar:')), isTrue);
  });

  test('deleteAll leaves nothing behind (sign-out)', () async {
    final jar = PersistCookieJar(storage: SecureCookieStorage());
    await jar.saveFromResponse(uri, [sessionCookie()]);

    await jar.deleteAll();

    expect(await const FlutterSecureStorage().readAll(), isEmpty);
    final reopened = PersistCookieJar(storage: SecureCookieStorage());
    expect(await reopened.loadForRequest(uri), isEmpty);
  });

  test('purging the jar does not touch other secure values', () async {
    const other = FlutterSecureStorage();
    await other.write(key: 'biometric_unlock_user-1', value: 'true');
    final jar = PersistCookieJar(storage: SecureCookieStorage());
    await jar.saveFromResponse(uri, [sessionCookie()]);

    await jar.deleteAll();

    expect(await other.read(key: 'biometric_unlock_user-1'), 'true');
  });
}
