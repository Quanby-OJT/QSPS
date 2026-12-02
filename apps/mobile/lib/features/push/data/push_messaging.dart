// The token calls below are deprecated in firebase_messaging 17 in favour of
// the new FID registration APIs. They still work, and the server sends to
// these tokens; move to the new APIs in a later upgrade (MOB-5).
// ignore_for_file: deprecated_member_use

import 'package:firebase_messaging/firebase_messaging.dart';

/// A push message as the app reads it: the text shown and the data that says
/// which screen to open.
class PushNotice {
  const PushNotice({this.title, this.body, this.data = const {}});

  final String? title;
  final String? body;
  final Map<String, dynamic> data;
}

/// The push service as the app uses it (MOB-5). [FirebasePushMessaging] is the
/// real one; tests use a fake, so no test needs Firebase.
abstract class PushMessaging {
  /// The phone's current push token, or null when none can be had.
  Future<String?> getToken();

  /// Deletes the phone's token, so a later [getToken] issues a new one and the
  /// old one stops working.
  Future<void> deleteToken();

  /// A new token, whenever the push service rotates it.
  Stream<String> get onTokenRefresh;

  /// Whether the phone lets the app show notifications.
  Future<bool> isAllowed();

  /// Asks the phone for permission when it has not been decided yet; answers
  /// whether notifications are allowed afterwards.
  Future<bool> requestPermission();

  /// A push that arrives while the app is open. The phone shows nothing by
  /// itself then, so the app shows it.
  Stream<PushNotice> get onForeground;

  /// A notification tapped while the app was in the background.
  Stream<PushNotice> get onOpened;

  /// The notification that started the app from closed, if any.
  Future<PushNotice?> initialNotice();
}

/// [PushMessaging] over Firebase Cloud Messaging. Only built when
/// `FirebaseConstants.isEnabled`, after `Firebase.initializeApp`.
class FirebasePushMessaging implements PushMessaging {
  FirebasePushMessaging([FirebaseMessaging? messaging])
    : _messaging = messaging ?? FirebaseMessaging.instance;

  final FirebaseMessaging _messaging;

  static PushNotice _notice(RemoteMessage message) => PushNotice(
    title: message.notification?.title,
    body: message.notification?.body,
    data: message.data,
  );

  static bool _allowed(NotificationSettings settings) =>
      settings.authorizationStatus == AuthorizationStatus.authorized ||
      settings.authorizationStatus == AuthorizationStatus.provisional;

  @override
  Future<String?> getToken() => _messaging.getToken();

  @override
  Future<void> deleteToken() => _messaging.deleteToken();

  @override
  Stream<String> get onTokenRefresh => _messaging.onTokenRefresh;

  @override
  Future<bool> isAllowed() async =>
      _allowed(await _messaging.getNotificationSettings());

  @override
  Future<bool> requestPermission() async =>
      _allowed(await _messaging.requestPermission());

  @override
  Stream<PushNotice> get onForeground =>
      FirebaseMessaging.onMessage.map(_notice);

  @override
  Stream<PushNotice> get onOpened =>
      FirebaseMessaging.onMessageOpenedApp.map(_notice);

  @override
  Future<PushNotice?> initialNotice() async {
    final message = await _messaging.getInitialMessage();
    return message == null ? null : _notice(message);
  }
}
