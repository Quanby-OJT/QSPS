import 'dart:async';
import 'dart:io';

import 'package:connectivity_plus/connectivity_plus.dart';
import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/services/api/api_client.dart';

/// Whether the phone has a network at all (Wi-Fi, mobile data, ethernet...).
///
/// Only a hint: a phone on Wi-Fi with no internet still says "connected". The
/// app therefore also watches its own requests (see [ReachabilityInterceptor]).
abstract class ConnectivitySource {
  /// The state right now.
  Future<bool> hasNetwork();

  /// Every change from now on.
  Stream<bool> get changes;
}

/// The default in tests and anywhere the plugin is not set up: always online.
///
/// `main.dart` replaces it with [PluginConnectivitySource]. Keeping the plugin
/// out of the default means a widget test never touches a platform channel.
class AlwaysOnlineSource implements ConnectivitySource {
  const AlwaysOnlineSource();

  @override
  Future<bool> hasNetwork() async => true;

  @override
  Stream<bool> get changes => const Stream<bool>.empty();
}

/// The phone's own answer, from `connectivity_plus`.
class PluginConnectivitySource implements ConnectivitySource {
  PluginConnectivitySource([Connectivity? connectivity])
    : _connectivity = connectivity ?? Connectivity();

  final Connectivity _connectivity;

  static bool _anyNetwork(List<ConnectivityResult> results) =>
      results.any((result) => result != ConnectivityResult.none);

  @override
  Future<bool> hasNetwork() async {
    try {
      return _anyNetwork(await _connectivity.checkConnectivity());
    } catch (_) {
      // When the plugin cannot say, the requests themselves will tell.
      return true;
    }
  }

  @override
  Stream<bool> get changes => _connectivity.onConnectivityChanged
      .map(_anyNetwork)
      .handleError((Object _) {});
}

/// Which [ConnectivitySource] the app listens to. Overridden in `main.dart`.
final connectivitySourceProvider = Provider<ConnectivitySource>(
  (ref) => const AlwaysOnlineSource(),
);

/// What the app knows about its connection.
class NetworkStatus {
  const NetworkStatus({this.deviceOnline = true, this.serverReachable = true});

  /// The phone says it has a network.
  final bool deviceOnline;

  /// The last request got an answer (any answer, even an error status).
  final bool serverReachable;

  /// The app shows the offline banner and blocks every write.
  bool get offline => !deviceOnline || !serverReachable;

  NetworkStatus copyWith({bool? deviceOnline, bool? serverReachable}) =>
      NetworkStatus(
        deviceOnline: deviceOnline ?? this.deviceOnline,
        serverReachable: serverReachable ?? this.serverReachable,
      );

  @override
  bool operator ==(Object other) =>
      other is NetworkStatus &&
      other.deviceOnline == deviceOnline &&
      other.serverReachable == serverReachable;

  @override
  int get hashCode => Object.hash(deviceOnline, serverReachable);
}

/// Tracks [NetworkStatus] from two signals:
///
/// * the phone's connectivity ([connectivitySourceProvider]), and
/// * the app's own requests: one that gets no answer at all (no route, DNS
///   failure, timeout) marks the server unreachable; the next one that gets
///   any answer marks it reachable again.
///
/// It installs a [ReachabilityInterceptor] on the app's [Dio] for as long as
/// it lives. A change of connectivity back to "has a network" clears the
/// failed-request flag, so the banner goes as soon as the phone reconnects;
/// if requests still fail, it comes back with the next one.
class NetworkStatusController extends Notifier<NetworkStatus> {
  @override
  NetworkStatus build() {
    final source = ref.watch(connectivitySourceProvider);

    final interceptor = ReachabilityInterceptor(
      onReachable: () => _setReachable(true),
      onUnreachable: () => _setReachable(false),
    );
    Dio? dio;
    try {
      dio = ref.watch(dioProvider);
    } catch (_) {
      // A widget test with no client: only connectivity is watched.
    }
    dio?.interceptors.add(interceptor);

    final subscription = source.changes.listen(_setDeviceOnline);
    unawaited(source.hasNetwork().then(_setDeviceOnline));

    ref.onDispose(() {
      dio?.interceptors.remove(interceptor);
      subscription.cancel();
    });
    return const NetworkStatus();
  }

  void _setDeviceOnline(bool online) {
    if (!ref.mounted) return;
    state = online
        // A fresh network deserves a fresh try.
        ? state.copyWith(deviceOnline: true, serverReachable: true)
        : state.copyWith(deviceOnline: false);
  }

  void _setReachable(bool reachable) {
    if (!ref.mounted) return;
    state = state.copyWith(serverReachable: reachable);
  }
}

final networkStatusProvider =
    NotifierProvider<NetworkStatusController, NetworkStatus>(
      NetworkStatusController.new,
    );

/// True while the app is offline: show the banner, keep writes disabled.
final isOfflineProvider = Provider<bool>(
  (ref) => ref.watch(networkStatusProvider).offline,
);

/// Reports, for every request, whether the server answered.
///
/// An answer with an error status (404, 500...) still counts as reachable: the
/// server is there. Only a request that never got an answer counts as
/// unreachable. A request the app cancelled says nothing either way.
class ReachabilityInterceptor extends Interceptor {
  ReachabilityInterceptor({
    required this.onReachable,
    required this.onUnreachable,
  });

  final void Function() onReachable;
  final void Function() onUnreachable;

  @override
  void onResponse(
    Response<dynamic> response,
    ResponseInterceptorHandler handler,
  ) {
    onReachable();
    handler.next(response);
  }

  @override
  void onError(DioException err, ErrorInterceptorHandler handler) {
    if (err.response != null) {
      onReachable();
    } else if (isNoAnswer(err)) {
      onUnreachable();
    }
    handler.next(err);
  }

  /// Whether [error] means the request got no answer from the server.
  static bool isNoAnswer(DioException error) {
    if (error.response != null) return false;
    switch (error.type) {
      case DioExceptionType.connectionError:
      case DioExceptionType.connectionTimeout:
      case DioExceptionType.sendTimeout:
      case DioExceptionType.receiveTimeout:
        return true;
      case DioExceptionType.unknown:
        return error.error is SocketException;
      case DioExceptionType.badCertificate:
      case DioExceptionType.badResponse:
      case DioExceptionType.cancel:
        return false;
    }
  }
}
