import 'package:socket_io_client/socket_io_client.dart' as io;

/// The parts of a Socket.IO client the app uses. [SocketIoRealtimeSocket] is
/// the real one; tests use a fake, so no test opens a connection.
abstract class RealtimeSocket {
  bool get connected;

  /// The handshake failed. [error] is what the server or transport said.
  void onConnectError(void Function(Object? error) handler);

  /// The connection closed. [reason] is Socket.IO's reason string.
  void onDisconnect(void Function(Object? reason) handler);

  /// A server event.
  void on(String event, void Function(Object? data) handler);

  void connect();

  /// Closes the connection and stops any reconnection for good.
  void dispose();
}

/// Builds a socket for [url] at transport [path], sending [headers] with the
/// handshake (the session cookie).
typedef RealtimeSocketConnector =
    RealtimeSocket Function(Uri url, String path, Map<String, String> headers);

/// [RealtimeSocket] over `socket_io_client`.
///
/// Reconnects by itself after a dropped connection, waiting 1 s, then
/// doubling up to 30 s, with jitter. It does not reconnect after the server
/// refused the handshake or closed the connection; [RealtimeNotifications]
/// decides when to try again.
class SocketIoRealtimeSocket implements RealtimeSocket {
  SocketIoRealtimeSocket(Uri url, String path, Map<String, String> headers)
    : _socket = io.io(
        url.toString(),
        io.OptionBuilder()
            .setPath(path)
            .setExtraHeaders(headers)
            .disableAutoConnect()
            .enableForceNew()
            .enableReconnection()
            .setReconnectionDelay(1000)
            .setReconnectionDelayMax(30000)
            .setRandomizationFactor(0.5)
            .build(),
      );

  /// The default [RealtimeSocketConnector].
  static RealtimeSocket connector(
    Uri url,
    String path,
    Map<String, String> headers,
  ) => SocketIoRealtimeSocket(url, path, headers);

  final io.Socket _socket;

  @override
  bool get connected => _socket.connected;

  @override
  void onConnectError(void Function(Object? error) handler) =>
      _socket.onConnectError(handler);

  @override
  void onDisconnect(void Function(Object? reason) handler) =>
      _socket.onDisconnect(handler);

  @override
  void on(String event, void Function(Object? data) handler) =>
      _socket.on(event, handler);

  @override
  void connect() => _socket.connect();

  @override
  void dispose() => _socket.dispose();
}
