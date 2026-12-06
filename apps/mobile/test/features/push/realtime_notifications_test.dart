import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/push/data/push_messaging.dart';
import 'package:mobile/features/push/data/push_preference.dart';
import 'package:mobile/features/push/data/realtime_notifications.dart';
import 'package:mobile/features/push/data/realtime_socket.dart';
import 'package:shared_preferences/shared_preferences.dart';

class FakeSocket implements RealtimeSocket {
  FakeSocket(this.url, this.path, this.headers);

  final Uri url;
  final String path;
  final Map<String, String> headers;
  bool connectCalled = false;
  bool disposed = false;
  bool isConnected = false;
  void Function(Object?)? _connectError;
  void Function(Object?)? _disconnect;
  final _events = <String, void Function(Object?)>{};

  @override
  bool get connected => isConnected;

  @override
  void onConnectError(void Function(Object? error) handler) =>
      _connectError = handler;

  @override
  void onDisconnect(void Function(Object? reason) handler) =>
      _disconnect = handler;

  @override
  void on(String event, void Function(Object? data) handler) =>
      _events[event] = handler;

  @override
  void connect() {
    connectCalled = true;
    isConnected = true;
  }

  @override
  void dispose() {
    disposed = true;
    isConnected = false;
  }

  void refuse(Object? error) {
    isConnected = false;
    _connectError?.call(error);
  }

  void drop(String reason) {
    isConnected = false;
    _disconnect?.call(reason);
  }

  void emit(String event, Object? data) => _events[event]?.call(data);
}

void main() {
  late List<FakeSocket> sockets;
  late List<PushNotice> notices;
  late PushPreference preference;
  late Completer<Map<String, String>>? pendingHeaders;

  Future<RealtimeNotifications> build({bool enabled = true}) async {
    SharedPreferences.setMockInitialValues({PushPreference.key: enabled});
    preference = PushPreference(await SharedPreferences.getInstance());
    sockets = [];
    notices = [];
    pendingHeaders = null;
    return RealtimeNotifications(
      preference: preference,
      headers: () =>
          pendingHeaders?.future ??
          Future.value({'cookie': 'better-auth.session_token=abc'}),
      onNotice: notices.add,
      url: Uri.parse('https://api.example.test/realtime'),
      path: '/api/socket.io',
      connector: (url, path, headers) {
        final socket = FakeSocket(url, path, headers);
        sockets.add(socket);
        return socket;
      },
    );
  }

  test('connects after sign-in with the session cookie', () async {
    final realtime = await build();
    expect(realtime.active, isFalse);
    await realtime.signedIn();
    expect(sockets, hasLength(1));
    expect(sockets.single.connectCalled, isTrue);
    expect(sockets.single.headers, {'cookie': 'better-auth.session_token=abc'});
    expect(sockets.single.url.path, '/realtime');
    expect(sockets.single.path, '/api/socket.io');
    expect(realtime.connected, isTrue);
  });

  test(
    'disconnects on sign-out and connects again on the next sign-in',
    () async {
      final realtime = await build();
      await realtime.signedIn();
      realtime.signedOut();
      expect(sockets.single.disposed, isTrue);
      expect(realtime.active, isFalse);

      await realtime.signedIn();
      expect(sockets, hasLength(2));
      expect(sockets.last.connectCalled, isTrue);
    },
  );

  test('does not connect while push is off, and follows the switch', () async {
    final realtime = await build(enabled: false);
    await realtime.signedIn();
    expect(sockets, isEmpty);

    await preference.setEnabled(true);
    await realtime.setEnabled(true);
    expect(sockets, hasLength(1));

    await preference.setEnabled(false);
    await realtime.setEnabled(false);
    expect(sockets.single.disposed, isTrue);
    expect(realtime.active, isFalse);
  });

  test('a sign-out while the cookie is read opens nothing', () async {
    final realtime = await build();
    pendingHeaders = Completer();
    final opening = realtime.signedIn();
    realtime.signedOut();
    pendingHeaders!.complete({'cookie': 'x=y'});
    await opening;
    expect(sockets, isEmpty);
  });

  test('stops after the server refuses the session, until resume', () async {
    final realtime = await build();
    await realtime.signedIn();
    sockets.single.refuse({'message': 'unauthorized'});
    expect(sockets.single.disposed, isTrue);

    // Another trigger does not hammer the server.
    await realtime.setEnabled(false);
    await realtime.signedIn();
    expect(sockets, hasLength(2), reason: 'sign-in clears the refusal');

    sockets.last.refuse({'message': 'unauthorized'});
    await realtime.resumed();
    expect(sockets, hasLength(3), reason: 'resume tries once more');
  });

  test('leaves a transport error to the socket\'s own backoff', () async {
    final realtime = await build();
    await realtime.signedIn();
    sockets.single.refuse('websocket error');
    expect(sockets.single.disposed, isFalse);
    expect(realtime.active, isTrue);
  });

  test('reopens on resume when the connection is down, not when up', () async {
    final realtime = await build();
    await realtime.signedIn();
    await realtime.resumed();
    expect(sockets, hasLength(1));

    sockets.single.drop('io server disconnect');
    expect(sockets.single.disposed, isTrue);
    await realtime.resumed();
    expect(sockets, hasLength(2));
    expect(realtime.connected, isTrue);
  });

  test('does not reconnect on resume when signed out', () async {
    final realtime = await build();
    await realtime.resumed();
    expect(sockets, isEmpty);
  });

  test(
    'turns each notification event into a notice with its deep link',
    () async {
      final realtime = await build();
      await realtime.signedIn();
      sockets.single.emit('notification', {
        'title': 'Payment received',
        'body': 'Reference: REF-ABC',
        'template': 'payment_received',
        'data': {
          'template': 'payment_received',
          'referenceNumber': 'REF-ABC',
          'paymentId': '20',
        },
      });
      expect(notices, hasLength(1));
      expect(notices.single.title, 'Payment received');
      expect(notices.single.body, 'Reference: REF-ABC');
      expect(notices.single.data, {
        'template': 'payment_received',
        'referenceNumber': 'REF-ABC',
        'paymentId': '20',
      });
    },
  );

  test('ignores events from a socket it already closed, and junk', () async {
    final realtime = await build();
    await realtime.signedIn();
    final old = sockets.single;
    realtime.signedOut();
    old.emit('notification', {'title': 'late', 'body': 'late'});
    expect(notices, isEmpty);

    await realtime.signedIn();
    sockets.last.emit('notification', 'not a map');
    sockets.last.emit('notification', {'data': {}});
    expect(notices, isEmpty);
  });

  test('parseNotice keeps the template even when data lacks it', () {
    final notice = RealtimeNotifications.parseNotice({
      'title': 'Booking confirmed',
      'body': 'Reference: REF-DEF',
      'template': 'booking_confirmed',
      'data': {'bookingId': 41},
    });
    expect(notice!.data, {'bookingId': '41', 'template': 'booking_confirmed'});
  });
}
