import 'dart:async';

import 'package:mobile/core/constants/realtime_constants.dart';
import 'package:mobile/features/push/data/push_messaging.dart';
import 'package:mobile/features/push/data/push_preference.dart';
import 'package:mobile/features/push/data/realtime_socket.dart';

/// Push notifications over Socket.IO while the app is open.
///
/// - Connects once the client is signed in and keeps push on; disconnects on
///   sign-out and when push is turned off.
/// - A dropped connection reconnects by itself with backoff (see
///   [SocketIoRealtimeSocket]). When the app comes back to the foreground, a
///   connection that is not up is opened again, with the current session.
/// - A handshake the server refuses (no valid session) is not retried until
///   the next sign-in, resume or switch change.
/// - Each `notification` event becomes a [PushNotice] for [onNotice].
///
/// The handshake carries the session cookie from [headers]; nothing is
/// logged. A closed app receives nothing: that would need FCM or APNs.
class RealtimeNotifications {
  RealtimeNotifications({
    required this.preference,
    required this.headers,
    required this.onNotice,
    RealtimeSocketConnector? connector,
    Uri? url,
    String? path,
  }) : _connector = connector ?? SocketIoRealtimeSocket.connector,
       _url = url,
       _path = path;

  final PushPreference preference;

  /// The handshake headers: the session cookie for the API.
  final Future<Map<String, String>> Function() headers;

  final void Function(PushNotice notice) onNotice;

  final RealtimeSocketConnector _connector;
  final Uri? _url;
  final String? _path;

  RealtimeSocket? _socket;
  bool _signedIn = false;
  bool _refused = false;
  int _generation = 0;

  /// Whether a socket is open or opening.
  bool get active => _socket != null;

  /// Whether the socket is connected now.
  bool get connected => _socket?.connected ?? false;

  /// Call once a session exists (sign-in, or a saved session on launch).
  Future<void> signedIn() async {
    _signedIn = true;
    _refused = false;
    await _open();
  }

  /// Call on sign-out.
  void signedOut() {
    _signedIn = false;
    _close();
  }

  /// Follows the push switch on the Settings tab.
  Future<void> setEnabled(bool value) async {
    if (!value) {
      _close();
      return;
    }
    _refused = false;
    await _open();
  }

  /// Call when the app returns to the foreground.
  Future<void> resumed() async {
    if (!_signedIn || connected) return;
    _close();
    _refused = false;
    await _open();
  }

  Future<void> _open() async {
    if (!_signedIn || !preference.enabled || _refused || _socket != null) {
      return;
    }
    final generation = ++_generation;
    final Map<String, String> handshake;
    try {
      handshake = await headers();
    } catch (_) {
      return;
    }
    // Signed out, switched off or reopened while the cookie was read.
    if (generation != _generation || !_signedIn || !preference.enabled) {
      return;
    }
    final socket = _connector(
      _url ?? RealtimeConstants.namespaceUrl(),
      _path ?? RealtimeConstants.socketPath(),
      handshake,
    );
    _socket = socket;
    socket
      ..onConnectError((error) {
        if (!identical(_socket, socket) || !_isUnauthorized(error)) return;
        _refused = true;
        _close();
      })
      ..onDisconnect((reason) {
        // The server closed it (session expired): Socket.IO will not
        // reconnect by itself. The next resume or sign-in opens it again.
        if (identical(_socket, socket) && reason == 'io server disconnect') {
          _close();
        }
      })
      ..on(RealtimeConstants.notificationEvent, (data) {
        if (!identical(_socket, socket)) return;
        final notice = parseNotice(data);
        if (notice != null) onNotice(notice);
      })
      ..connect();
  }

  void _close() {
    _generation++;
    final socket = _socket;
    _socket = null;
    socket?.dispose();
  }

  static bool _isUnauthorized(Object? error) {
    if (error is Map) return error['message'] == RealtimeConstants.unauthorized;
    return error?.toString() == RealtimeConstants.unauthorized;
  }

  /// The [PushNotice] in a `notification` event, or null when it is not one.
  /// The deep-link data always carries `template`.
  static PushNotice? parseNotice(Object? data) {
    if (data is! Map) return null;
    final title = data['title'];
    final body = data['body'];
    final raw = data['data'];
    final payload = <String, dynamic>{
      if (raw is Map)
        for (final entry in raw.entries)
          if (entry.key is String && entry.value != null)
            entry.key as String: entry.value.toString(),
    };
    final template = data['template'];
    if (template is String && !payload.containsKey('template')) {
      payload['template'] = template;
    }
    if (title is! String && body is! String) return null;
    return PushNotice(
      title: title is String ? title : null,
      body: body is String ? body : null,
      data: payload,
    );
  }

  void dispose() => _close();
}
