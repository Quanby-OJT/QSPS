import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/push/data/device_tokens_repository.dart';
import 'package:mobile/features/push/data/push_messaging.dart';
import 'package:mobile/features/push/data/push_preference.dart';
import 'package:mobile/features/push/data/push_registration.dart';
import 'package:shared_preferences/shared_preferences.dart';

class FakeMessaging implements PushMessaging {
  String? token = 'token-1';
  bool allowed = true;
  bool permissionAnswer = true;
  int deleted = 0;
  int permissionRequests = 0;
  final refresh = StreamController<String>.broadcast();

  @override
  Future<String?> getToken() async => token;

  @override
  Future<void> deleteToken() async {
    deleted++;
    token = null;
  }

  @override
  Stream<String> get onTokenRefresh => refresh.stream;

  @override
  Future<bool> isAllowed() async => allowed;

  @override
  Future<bool> requestPermission() async {
    permissionRequests++;
    allowed = permissionAnswer;
    return allowed;
  }

  @override
  Stream<PushNotice> get onForeground => const Stream.empty();

  @override
  Stream<PushNotice> get onOpened => const Stream.empty();

  @override
  Future<PushNotice?> initialNotice() async => null;
}

class FakeRepository implements DeviceTokensRepository {
  final registered = <(String, String)>[];
  final removed = <String>[];
  bool offline = false;

  @override
  Future<void> register({
    required String platform,
    required String token,
  }) async {
    if (offline) throw Exception('offline');
    registered.add((platform, token));
  }

  @override
  Future<void> remove(String token) async {
    if (offline) throw Exception('offline');
    removed.add(token);
  }
}

void main() {
  late FakeMessaging messaging;
  late FakeRepository repository;
  late PushPreference preference;

  Future<PushRegistration> build({PushMessaging? source}) async {
    SharedPreferences.setMockInitialValues({});
    preference = PushPreference(await SharedPreferences.getInstance());
    return PushRegistration(
      messaging: source,
      repository: repository,
      preference: preference,
      platform: () => 'android',
    );
  }

  setUp(() {
    messaging = FakeMessaging();
    repository = FakeRepository();
  });

  test('registers the phone once after sign-in', () async {
    final registration = await build(source: messaging);

    await registration.signedIn();
    await registration.sync();

    expect(repository.registered, [('android', 'token-1')]);
  });

  test('registers nothing while the phone blocks notifications', () async {
    final registration = await build(source: messaging);
    messaging.allowed = false;

    await registration.signedIn();

    expect(repository.registered, isEmpty);
  });

  test('registers a rotated token', () async {
    final registration = await build(source: messaging);
    await registration.signedIn();

    messaging.refresh.add('token-2');
    await Future<void>.delayed(Duration.zero);

    expect(repository.registered.last, ('android', 'token-2'));
  });

  test('sign-out removes the token from the server and the phone', () async {
    final registration = await build(source: messaging);
    await registration.signedIn();

    await registration.signOut();

    expect(repository.removed, ['token-1']);
    expect(messaging.deleted, 1);
    messaging.refresh.add('token-3');
    await Future<void>.delayed(Duration.zero);
    expect(repository.registered, [('android', 'token-1')]);
  });

  test('sign-out still completes on the phone when offline', () async {
    final registration = await build(source: messaging);
    await registration.signedIn();
    repository.offline = true;

    await registration.signOut();

    expect(messaging.deleted, 1);
  });

  test('turning push off removes the phone and keeps it off', () async {
    final registration = await build(source: messaging);
    await registration.signedIn();

    await registration.setEnabled(false);

    expect(repository.removed, ['token-1']);
    expect(preference.enabled, isFalse);
    messaging.token = 'token-4';
    await registration.sync();
    expect(repository.registered, [('android', 'token-1')]);
  });

  test('turning push on asks the phone, then registers', () async {
    final registration = await build(source: messaging);
    await registration.signedIn();
    await registration.setEnabled(false);
    messaging.token = 'token-5';
    messaging.allowed = false;

    final allowed = await registration.setEnabled(true);

    expect(allowed, isTrue);
    expect(messaging.permissionRequests, 1);
    expect(repository.registered.last, ('android', 'token-5'));
  });

  test('turning push on reports a refusal by the phone', () async {
    final registration = await build(source: messaging);
    await registration.signedIn();
    messaging.permissionAnswer = false;

    expect(await registration.setEnabled(true), isFalse);
  });

  test('does nothing in a build without Firebase', () async {
    final registration = await build();

    expect(registration.available, isFalse);
    await registration.signedIn();
    await registration.signOut();
    expect(await registration.setEnabled(true), isFalse);
    expect(repository.registered, isEmpty);
    expect(repository.removed, isEmpty);
  });
}
