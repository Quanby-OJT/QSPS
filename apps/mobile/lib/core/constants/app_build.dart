import 'package:mobile/core/constants/sentry_constants.dart';

/// The build number of the running app: the `N` in `version: 1.0.0+N`.
///
/// The app carries no `package_info_plus` dependency and Dart cannot read
/// `pubspec.yaml` at runtime, so a release build is told its own number with
/// `--dart-define=APP_BUILD_NUMBER=N`, the same value it passes to
/// `--build-number`. The release workflow sets both from one variable. A build
/// without the define (local work, tests) falls back to the mirrored number in
/// [SentryConstants], which only ever matters for the update check below, and
/// that check lets an unknown build in.
class AppBuild {
  AppBuild._();

  static const String _define = String.fromEnvironment('APP_BUILD_NUMBER');

  static int get number =>
      int.tryParse(_define) ?? int.tryParse(SentryConstants.buildNumber) ?? 1;
}
