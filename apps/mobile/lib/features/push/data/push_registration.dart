import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:mobile/features/push/data/device_tokens_repository.dart';
import 'package:mobile/features/push/data/push_messaging.dart';
import 'package:mobile/features/push/data/push_preference.dart';

/// Keeps the server's list of this phone's push tokens right (MOB-5).
///
/// - After sign-in, and whenever the push service rotates the token, the
///   token is registered, but only while the client keeps push on and the
///   phone allows notifications.
/// - On sign-out, and when the client turns push off, the token is removed
///   from the server and deleted on the phone, so nothing more is sent here.
///
/// [messaging] is null in a build without Firebase configuration; then every
/// method does nothing.
class PushRegistration {
  PushRegistration({
    required this.messaging,
    required this.repository,
    required this.preference,
    String Function()? platform,
  }) : _platform = platform ?? currentPlatform;

  final PushMessaging? messaging;
  final DeviceTokensRepository repository;
  final PushPreference preference;
  final String Function() _platform;

  /// How long sign-out waits for the push service and the server. Sign-out
  /// always completes on the phone; this only bounds the wait.
  static const timeout = Duration(seconds: 5);

  String? _registered;
  bool _signedIn = false;
  StreamSubscription<String>? _refresh;

  /// `android` or `ios`, as the server expects.
  static String currentPlatform() =>
      defaultTargetPlatform == TargetPlatform.iOS ? 'ios' : 'android';

  /// Whether this build can receive push notifications at all.
  bool get available => messaging != null;

  /// Whether the client wants push on this phone.
  bool get enabled => preference.enabled;

  /// Call once a session exists (sign-in, or a saved session on launch).
  Future<void> signedIn() async {
    final source = messaging;
    if (source == null) return;
    _signedIn = true;
    _refresh ??= source.onTokenRefresh.listen((token) {
      if (_signedIn && preference.enabled) {
        unawaited(_register(token).catchError((Object _) {}));
      }
    });
    await sync();
  }

  /// Registers the current token when push is on and allowed. Safe to call
  /// often: a token the server already has is not sent again.
  Future<void> sync() async {
    final source = messaging;
    if (source == null || !_signedIn || !preference.enabled) return;
    if (!await source.isAllowed()) return;
    final token = await source.getToken();
    if (token == null || token.isEmpty) return;
    await _register(token);
  }

  /// Call while the session still exists, before the sign-out request.
  Future<void> signOut() async {
    _signedIn = false;
    await _unregister();
  }

  /// Turns push on or off for this phone. Turning it on asks the phone for
  /// permission when needed; answers whether notifications can be shown.
  Future<bool> setEnabled(bool value) async {
    await preference.setEnabled(value);
    final source = messaging;
    if (source == null) return false;
    if (!value) {
      await _unregister();
      return false;
    }
    final allowed = await source.requestPermission();
    if (allowed) await sync();
    return allowed;
  }

  Future<void> _register(String token) async {
    if (token == _registered) return;
    await repository.register(platform: _platform(), token: token);
    _registered = token;
  }

  Future<void> _unregister() async {
    final source = messaging;
    if (source == null) return;
    String? token = _registered;
    _registered = null;
    try {
      token ??= await source.getToken().timeout(timeout);
    } catch (_) {
      token = null;
    }
    if (token != null && token.isNotEmpty) {
      try {
        await repository.remove(token).timeout(timeout);
      } catch (_) {
        // The server keeps the token for now. Deleting it below makes the
        // push service reject it, and the server then removes it.
      }
    }
    try {
      await source.deleteToken().timeout(timeout);
    } catch (_) {}
  }

  Future<void> dispose() async {
    await _refresh?.cancel();
    _refresh = null;
  }
}
