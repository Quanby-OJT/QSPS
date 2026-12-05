import 'dart:math';

import 'package:mobile/features/push/data/push_messaging.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// The push "token" of a build without Firebase, where notifications arrive
/// over Socket.IO while the app is open (see `RealtimeNotifications`).
///
/// The token is a random install id. Registered on the server it means "push
/// is on for this phone", so the server queues push notifications for the
/// client exactly as it does for a Firebase token, and the Settings switch
/// and sign-out remove it the same way. It carries nothing about the phone.
///
/// In-app delivery needs no phone permission, so [isAllowed] is always true.
/// [requestPermission] still asks the phone (once, through [askPhone]) so a
/// notification can be shown while the app is in the background.
class InstallIdPushMessaging implements PushMessaging {
  InstallIdPushMessaging(this._prefs, {Future<void> Function()? askPhone})
    : _askPhone = askPhone;

  final SharedPreferences _prefs;
  final Future<void> Function()? _askPhone;

  static const key = 'realtime_install_id';

  /// Prefix that tells the id apart from a Firebase token.
  static const prefix = 'socket:';

  static String _newId() {
    final random = Random.secure();
    final hex = List.generate(
      16,
      (_) => random.nextInt(256).toRadixString(16).padLeft(2, '0'),
    ).join();
    return '$prefix$hex';
  }

  @override
  Future<String?> getToken() async {
    final saved = _prefs.getString(key);
    if (saved != null && saved.isNotEmpty) return saved;
    final id = _newId();
    await _prefs.setString(key, id);
    return id;
  }

  @override
  Future<void> deleteToken() => _prefs.remove(key);

  @override
  Stream<String> get onTokenRefresh => const Stream.empty();

  @override
  Future<bool> isAllowed() async => true;

  @override
  Future<bool> requestPermission() async {
    try {
      await _askPhone?.call();
    } catch (_) {
      // Background notifications stay off; in-app banners still work.
    }
    return true;
  }

  @override
  Stream<PushNotice> get onForeground => const Stream.empty();

  @override
  Stream<PushNotice> get onOpened => const Stream.empty();

  @override
  Future<PushNotice?> initialNotice() async => null;
}
