import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/auth/data/biometric_authenticator.dart';
import 'package:mobile/features/auth/data/biometric_preference_store.dart';
import 'package:mobile/features/auth/data/models/user_model.dart';
import 'package:mobile/features/auth/presentation/providers/app_lock_provider.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';

class _FakeAuthenticator implements BiometricAuthenticator {
  _FakeAuthenticator({this.available = true, this.passes = true});

  bool available;
  bool passes;
  int prompts = 0;

  @override
  Future<bool> isAvailable() async => available;

  @override
  Future<bool> authenticate({required String reason}) async {
    prompts++;
    return passes;
  }
}

class _FakeStore implements BiometricPreferenceStore {
  _FakeStore({Map<String, bool>? values, this.readError})
    : values = values ?? {};

  final Map<String, bool> values;
  final Object? readError;

  @override
  Future<bool> isEnabled(String userId) async {
    final error = readError;
    if (error != null) throw error;
    return values[userId] ?? false;
  }

  @override
  Future<void> setEnabled(String userId, bool enabled) async {
    values[userId] = enabled;
  }
}

final _user = UserModel(
  id: 'user-1',
  name: 'Test User',
  email: 't@example.com',
);

ProviderContainer _container({
  required _FakeAuthenticator authenticator,
  required _FakeStore store,
  bool signedIn = true,
}) {
  final container = ProviderContainer(
    overrides: [
      biometricAuthenticatorProvider.overrideWithValue(authenticator),
      biometricPreferenceStoreProvider.overrideWithValue(store),
      currentUserProvider.overrideWithValue(signedIn ? _user : null),
    ],
  );
  addTearDown(container.dispose);
  return container;
}

void main() {
  group('AppLockNotifier.evaluate', () {
    test('starts idle', () {
      final container = _container(
        authenticator: _FakeAuthenticator(),
        store: _FakeStore(),
      );

      expect(container.read(appLockProvider), AppLockPhase.idle);
    });

    test('a user who never turned it on is not locked', () async {
      final authenticator = _FakeAuthenticator();
      final container = _container(
        authenticator: authenticator,
        store: _FakeStore(),
      );

      await container.read(appLockProvider.notifier).evaluate('user-1');

      expect(container.read(appLockProvider), AppLockPhase.unlocked);
      expect(authenticator.prompts, 0);
    });

    test('a user who turned it on waits behind the lock', () async {
      final container = _container(
        authenticator: _FakeAuthenticator(),
        store: _FakeStore(values: {'user-1': true}),
      );

      await container.read(appLockProvider.notifier).evaluate('user-1');

      expect(container.read(appLockProvider), AppLockPhase.locked);
    });

    test("another account's choice does not lock this one", () async {
      final container = _container(
        authenticator: _FakeAuthenticator(),
        store: _FakeStore(values: {'someone-else': true}),
      );

      await container.read(appLockProvider.notifier).evaluate('user-1');

      expect(container.read(appLockProvider), AppLockPhase.unlocked);
    });

    test('a device that lost its lock does not shut the user out', () async {
      final container = _container(
        authenticator: _FakeAuthenticator(available: false),
        store: _FakeStore(values: {'user-1': true}),
      );

      await container.read(appLockProvider.notifier).evaluate('user-1');

      expect(container.read(appLockProvider), AppLockPhase.unlocked);
    });

    test('a failed read does not shut the user out', () async {
      final container = _container(
        authenticator: _FakeAuthenticator(),
        store: _FakeStore(readError: Exception('keystore')),
      );

      await container.read(appLockProvider.notifier).evaluate('user-1');

      expect(container.read(appLockProvider), AppLockPhase.unlocked);
    });

    test('it is decided once per launch', () async {
      final store = _FakeStore(values: {'user-1': true});
      final container = _container(
        authenticator: _FakeAuthenticator(),
        store: store,
      );
      final notifier = container.read(appLockProvider.notifier);

      await notifier.evaluate('user-1');
      store.values['user-1'] = false;
      await notifier.evaluate('user-1');

      expect(container.read(appLockProvider), AppLockPhase.locked);
    });
  });

  group('AppLockNotifier.unlock', () {
    test('a passed prompt opens the app', () async {
      final authenticator = _FakeAuthenticator();
      final container = _container(
        authenticator: authenticator,
        store: _FakeStore(values: {'user-1': true}),
      );
      final notifier = container.read(appLockProvider.notifier);
      await notifier.evaluate('user-1');

      final passed = await notifier.unlock();

      expect(passed, isTrue);
      expect(container.read(appLockProvider), AppLockPhase.unlocked);
      expect(authenticator.prompts, 1);
    });

    test('a failed prompt keeps the app locked', () async {
      final container = _container(
        authenticator: _FakeAuthenticator(passes: false),
        store: _FakeStore(values: {'user-1': true}),
      );
      final notifier = container.read(appLockProvider.notifier);
      await notifier.evaluate('user-1');

      final passed = await notifier.unlock();

      expect(passed, isFalse);
      expect(container.read(appLockProvider), AppLockPhase.locked);
    });
  });

  group('BiometricEnabledNotifier', () {
    test('reads the saved choice of the signed-in user', () async {
      final container = _container(
        authenticator: _FakeAuthenticator(),
        store: _FakeStore(values: {'user-1': true}),
      );

      expect(await container.read(biometricEnabledProvider.future), isTrue);
    });

    test('turning it on needs a passed prompt', () async {
      final store = _FakeStore();
      final container = _container(
        authenticator: _FakeAuthenticator(passes: false),
        store: store,
      );
      await container.read(biometricEnabledProvider.future);

      final done = await container
          .read(biometricEnabledProvider.notifier)
          .setEnabled(true);

      expect(done, isFalse);
      expect(store.values['user-1'], isNull);
      expect(container.read(biometricEnabledProvider).value, isFalse);
    });

    test('a passed prompt turns it on and saves it', () async {
      final store = _FakeStore();
      final container = _container(
        authenticator: _FakeAuthenticator(),
        store: store,
      );
      await container.read(biometricEnabledProvider.future);

      final done = await container
          .read(biometricEnabledProvider.notifier)
          .setEnabled(true);

      expect(done, isTrue);
      expect(store.values['user-1'], isTrue);
      expect(container.read(biometricEnabledProvider).value, isTrue);
    });

    test('turning it off needs no prompt', () async {
      final authenticator = _FakeAuthenticator(passes: false);
      final store = _FakeStore(values: {'user-1': true});
      final container = _container(authenticator: authenticator, store: store);
      await container.read(biometricEnabledProvider.future);

      final done = await container
          .read(biometricEnabledProvider.notifier)
          .setEnabled(false);

      expect(done, isTrue);
      expect(authenticator.prompts, 0);
      expect(store.values['user-1'], isFalse);
    });

    test('with nobody signed in nothing is saved', () async {
      final store = _FakeStore();
      final container = _container(
        authenticator: _FakeAuthenticator(),
        store: store,
        signedIn: false,
      );
      await container.read(biometricEnabledProvider.future);

      final done = await container
          .read(biometricEnabledProvider.notifier)
          .setEnabled(true);

      expect(done, isFalse);
      expect(store.values, isEmpty);
    });
  });
}
