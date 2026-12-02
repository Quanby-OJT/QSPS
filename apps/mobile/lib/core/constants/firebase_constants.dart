import 'package:firebase_core/firebase_core.dart';
import 'package:flutter/foundation.dart';

/// Firebase configuration for push notifications (MOB-5), resolved from
/// build-time configuration.
///
/// Same rule as [ApiConstants], [SentryConstants] and [PosthogConstants]: no
/// `google-services.json` or `.env` asset is bundled. Every value is compiled
/// in via `--dart-define`, so the project can move from our test Firebase
/// project to BOQ's own without a code change:
///
/// ```bash
/// flutter run \
///   --dart-define=FIREBASE_API_KEY=<Web API key> \
///   --dart-define=FIREBASE_APP_ID=<Android or iOS app ID> \
///   --dart-define=FIREBASE_MESSAGING_SENDER_ID=<project number> \
///   --dart-define=FIREBASE_PROJECT_ID=<project ID>
/// ```
///
/// A build without them is the app that existed before push: [isEnabled] is
/// `false`, Firebase is never set up, no token is created or sent, and the
/// Settings tab shows no push switch.
class FirebaseConstants {
  FirebaseConstants._();

  static const String _apiKey = String.fromEnvironment('FIREBASE_API_KEY');
  static const String _appId = String.fromEnvironment('FIREBASE_APP_ID');
  static const String _messagingSenderId = String.fromEnvironment(
    'FIREBASE_MESSAGING_SENDER_ID',
  );
  static const String _projectId = String.fromEnvironment(
    'FIREBASE_PROJECT_ID',
  );

  /// All four values are needed; any one alone is a misconfiguration.
  static bool get isEnabled => resolveEnabled(
    apiKey: _apiKey,
    appId: _appId,
    messagingSenderId: _messagingSenderId,
    projectId: _projectId,
  );

  /// The rule behind [isEnabled], separated so it can be tested without
  /// `--dart-define` values.
  @visibleForTesting
  static bool resolveEnabled({
    required String apiKey,
    required String appId,
    required String messagingSenderId,
    required String projectId,
  }) =>
      apiKey.isNotEmpty &&
      appId.isNotEmpty &&
      messagingSenderId.isNotEmpty &&
      projectId.isNotEmpty;

  /// The options passed to `Firebase.initializeApp`. Only read when
  /// [isEnabled]. The API key identifies the project; it is not a secret, but
  /// it is never logged either.
  static FirebaseOptions get options => const FirebaseOptions(
    apiKey: _apiKey,
    appId: _appId,
    messagingSenderId: _messagingSenderId,
    projectId: _projectId,
  );
}
