import 'dart:async';

import 'package:firebase_core/firebase_core.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/core/constants/firebase_constants.dart';
import 'package:mobile/core/constants/realtime_constants.dart';
import 'package:mobile/core/navigation/app_router.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/push/data/device_tokens_repository.dart';
import 'package:mobile/features/push/data/install_id_push_messaging.dart';
import 'package:mobile/features/push/data/push_messaging.dart';
import 'package:mobile/features/push/data/push_preference.dart';
import 'package:mobile/features/push/data/push_registration.dart';
import 'package:mobile/features/push/data/push_routes.dart';
import 'package:mobile/features/push/data/realtime_notifications.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/notifications/notification_service.dart';
import 'package:mobile/services/storage/theme_storage_service.dart';
import 'package:mobile/shared/widgets/app_toast.dart';

/// The push service: Firebase when the build has its configuration and it
/// started; otherwise, with realtime notifications on, the install id that
/// stands for this phone while notifications arrive over Socket.IO. Null
/// when neither is available.
final pushMessagingProvider = Provider<PushMessaging?>((ref) {
  if (FirebaseConstants.isEnabled && Firebase.apps.isNotEmpty) {
    return FirebasePushMessaging();
  }
  if (!RealtimeConstants.isEnabled) return null;
  return InstallIdPushMessaging(
    ref.watch(sharedPreferencesProvider),
    askPhone: NotificationService.instance.requestPermissionIfNeeded,
  );
});

/// Whether the app is in the foreground. Replaced in tests.
final appInForegroundProvider = Provider<bool Function()>(
  (ref) => () {
    final state = WidgetsBinding.instance.lifecycleState;
    return state == null || state == AppLifecycleState.resumed;
  },
);

/// Shows one realtime notification: an in-app banner with a View action while
/// the app is in the foreground, a phone notification while it runs in the
/// background. Both open the screen the notification names via [open].
void showRealtimeNotice(
  PushNotice notice, {
  required bool foreground,
  required void Function(Map<String, dynamic> data) open,
  Future<void> Function({
    required String title,
    required String body,
    Map<String, String?>? payload,
  })?
  showInBackground,
}) {
  final title = notice.title ?? 'QSPS';
  final body = notice.body ?? '';
  if (foreground) {
    AppToast.show(
      null,
      type: AppToastType.info,
      title: title,
      message: body,
      actionLabel: 'View',
      onAction: () => open(notice.data),
    );
    return;
  }
  final show = showInBackground ?? NotificationService.instance.show;
  unawaited(
    show(
      title: title,
      body: body,
      payload: {
        for (final entry in notice.data.entries)
          entry.key: entry.value?.toString(),
      },
    ).catchError((Object _) {}),
  );
}

/// The session cookie for the API, as the Socket.IO handshake sends it.
Future<Map<String, String>> sessionCookieHeaders(Ref ref) async {
  final cookies = await ref
      .read(cookieJarProvider)
      .loadForRequest(Uri.parse(ApiConstants.baseUrl));
  if (cookies.isEmpty) return const {};
  return {'cookie': cookies.map((c) => '${c.name}=${c.value}').join('; ')};
}

/// Notifications over Socket.IO while the app is open (null when this build
/// has realtime off). [pushBootstrapProvider] connects it after sign-in and
/// handles its notices; the Settings switch turns it on and off.
final realtimeNotificationsProvider = Provider<RealtimeNotifications?>((ref) {
  if (!RealtimeConstants.isEnabled) return null;
  final realtime = RealtimeNotifications(
    preference: PushPreference(ref.watch(sharedPreferencesProvider)),
    headers: () => sessionCookieHeaders(ref),
    onNotice: (notice) => RealtimeNotices._handler?.call(notice),
  );
  ref.onDispose(realtime.dispose);
  return realtime;
});

/// Hands a realtime notice to [pushBootstrapProvider], which knows the router.
class RealtimeNotices {
  RealtimeNotices._();

  static void Function(PushNotice notice)? _handler;
}

final pushRegistrationProvider = Provider<PushRegistration>((ref) {
  final registration = PushRegistration(
    messaging: ref.watch(pushMessagingProvider),
    repository: DeviceTokensRepository(ref.watch(dioProvider)),
    preference: PushPreference(ref.watch(sharedPreferencesProvider)),
  );
  ref.onDispose(registration.dispose);
  return registration;
});

/// Hands a tapped local notification (a push shown while the app was open)
/// to the app's navigation. Set by [pushBootstrapProvider]; called from the
/// notification action listener in `main.dart`.
class PushTaps {
  PushTaps._();

  static void Function(Map<String, dynamic> data)? _handler;

  static void open(Map<String, String?> payload) {
    _handler?.call(Map<String, dynamic>.from(payload));
  }
}

/// Wires push notifications into the running app (MOB-5). Watched by the root
/// widget, so it lives as long as the app:
///
/// - registers the phone after sign-in (sign-out removes it, in [AuthState]);
/// - shows a push that arrives while the app is open, as a local notification;
/// - opens the related screen when a notification is tapped, including the
///   one that started the app. A tap before the session is known waits until
///   the client is signed in.
final pushBootstrapProvider = Provider<void>((ref) {
  final messaging = ref.watch(pushMessagingProvider);
  if (messaging == null) return;

  final registration = ref.watch(pushRegistrationProvider);
  final router = ref.watch(appRouterProvider);
  String? pending;

  bool signedIn() {
    final auth = ref.read(authStateProvider);
    return !auth.isLoading && auth.value != null;
  }

  void go(String location) {
    if (location == '/') {
      router.go(location);
    } else {
      unawaited(router.push<void>(location));
    }
  }

  void open(Map<String, dynamic> data) {
    final location = pushLocation(data);
    if (signedIn()) {
      go(location);
    } else {
      pending = location;
    }
  }

  PushTaps._handler = open;

  // Realtime notifications (Socket.IO): connected while signed in with push
  // on, opened again when the app returns to the foreground.
  final realtime = ref.watch(realtimeNotificationsProvider);
  final foreground = ref.watch(appInForegroundProvider);
  RealtimeNotices._handler = (notice) =>
      showRealtimeNotice(notice, foreground: foreground(), open: open);
  final lifecycle = realtime == null
      ? null
      : AppLifecycleListener(
          onResume: () => unawaited(realtime.resumed().catchError((_) {})),
        );

  ref.listen(authStateProvider, (previous, next) {
    if (next.isLoading || next.value == null) {
      if (!next.isLoading) realtime?.signedOut();
      return;
    }
    final wasSignedIn =
        previous != null && !previous.isLoading && previous.value != null;
    if (wasSignedIn) return;
    unawaited(registration.signedIn().catchError((Object _) {}));
    if (realtime != null) {
      unawaited(realtime.signedIn().catchError((Object _) {}));
    }
    final target = pending;
    pending = null;
    if (target != null) go(target);
  }, fireImmediately: true);

  final subscriptions = [
    messaging.onForeground.listen((notice) {
      unawaited(
        NotificationService.instance.show(
          title: notice.title ?? 'QSPS',
          body: notice.body ?? '',
          payload: {
            for (final entry in notice.data.entries)
              entry.key: entry.value?.toString(),
          },
        ),
      );
    }),
    messaging.onOpened.listen((notice) => open(notice.data)),
  ];
  unawaited(
    messaging
        .initialNotice()
        .then((notice) {
          if (notice != null) open(notice.data);
        })
        .catchError((Object _) {}),
  );

  ref.onDispose(() {
    PushTaps._handler = null;
    RealtimeNotices._handler = null;
    lifecycle?.dispose();
    for (final subscription in subscriptions) {
      unawaited(subscription.cancel());
    }
  });
});
