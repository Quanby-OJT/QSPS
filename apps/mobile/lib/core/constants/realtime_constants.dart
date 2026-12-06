import 'package:mobile/core/constants/api_constants.dart';

/// Where the app's realtime notifications connect (Socket.IO).
///
/// The backend serves Socket.IO on namespace `/realtime` at transport path
/// `/api/socket.io` (see the backend README, "Realtime notifications
/// (Socket.IO)"). Both are derived from [ApiConstants.baseUrl].
///
/// Opt-in at build time, like Firebase, Sentry and PostHog: a build without
/// `--dart-define=REALTIME_NOTIFICATIONS=true` never connects, and (without
/// Firebase) shows no push switch. Use it with a backend running
/// `PUSH_PROVIDER=socket`.
class RealtimeConstants {
  RealtimeConstants._();

  static const bool _enabled = bool.fromEnvironment(
    'REALTIME_NOTIFICATIONS',
    defaultValue: false,
  );

  /// Namespace the backend gateway listens on.
  static const String namespace = '/realtime';

  /// Event that carries one notification.
  static const String notificationEvent = 'notification';

  /// Message of a handshake the server refused for want of a session.
  static const String unauthorized = 'unauthorized';

  /// Whether this build connects for realtime notifications.
  static bool get isEnabled => _enabled;

  /// The namespace URL for [baseUrl] (for example
  /// `https://api.example.com/api` gives `https://api.example.com/realtime`).
  static Uri namespaceUrl([String? baseUrl]) {
    final base = Uri.parse(baseUrl ?? ApiConstants.baseUrl);
    return base.replace(path: namespace, query: null, fragment: null);
  }

  /// The Socket.IO transport path for [baseUrl]: its path plus `/socket.io`
  /// (`/api` gives `/api/socket.io`).
  static String socketPath([String? baseUrl]) {
    final base = Uri.parse(baseUrl ?? ApiConstants.baseUrl);
    var path = base.path;
    while (path.endsWith('/')) {
      path = path.substring(0, path.length - 1);
    }
    return '$path/socket.io';
  }
}
