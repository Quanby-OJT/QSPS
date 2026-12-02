import 'dart:async';

import 'package:firebase_core/firebase_core.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/constants/firebase_constants.dart';
import 'package:mobile/core/navigation/app_router.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/push/data/device_tokens_repository.dart';
import 'package:mobile/features/push/data/push_messaging.dart';
import 'package:mobile/features/push/data/push_preference.dart';
import 'package:mobile/features/push/data/push_registration.dart';
import 'package:mobile/features/push/data/push_routes.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/notifications/notification_service.dart';
import 'package:mobile/services/storage/theme_storage_service.dart';

/// The push service, or null in a build without Firebase configuration or
/// when Firebase could not start.
final pushMessagingProvider = Provider<PushMessaging?>((ref) {
  if (!FirebaseConstants.isEnabled || Firebase.apps.isEmpty) return null;
  return FirebasePushMessaging();
});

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

  ref.listen(authStateProvider, (previous, next) {
    if (next.isLoading || next.value == null) return;
    final wasSignedIn =
        previous != null && !previous.isLoading && previous.value != null;
    if (wasSignedIn) return;
    unawaited(registration.signedIn().catchError((Object _) {}));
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
    for (final subscription in subscriptions) {
      unawaited(subscription.cancel());
    }
  });
});
