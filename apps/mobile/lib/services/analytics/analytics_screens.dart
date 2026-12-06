import 'package:flutter/widgets.dart';
import 'package:mobile/core/constants/posthog_constants.dart';
import 'package:mobile/core/navigation/app_router.dart';
import 'package:posthog_flutter/posthog_flutter.dart';

/// Records one screen name.
typedef AnalyticsScreenSink = void Function(String name);

/// Screen names for PostHog `$screen` events.
///
/// The tabs live inside one go_router route (`/`), so the route observer
/// alone would name every tab `root ('/')`. Two pieces fix that: the observer
/// names the root route after the tab it always opens on ([nameFor]), and the
/// bottom bar records each tab the user taps ([recordTabTap]).
abstract final class AnalyticsScreens {
  /// One name per bottom-bar position, in order. Keep in sync with HomeTabs.
  /// Scan opens its own route (`/scan`), which the observer records.
  static const tabs = ['/home', '/bookings', '/scan', '/documents', '/account'];

  /// The observer's name for a route: the root route is the Home tab, and the
  /// startup screen has none, so the observer skips it (it only covers the
  /// launch's first session check).
  static String? nameFor(RouteSettings settings) => switch (settings.name) {
    AppRoutes.home => tabs.first,
    AppRoutes.startup => null,
    final name => name,
  };

  /// The active sink. Production code never reassigns this; see [reset].
  static AnalyticsScreenSink apply = posthogSink;

  static void posthogSink(String name) {
    if (!PosthogConstants.isEnabled) return;
    Posthog().screen(screenName: name);
  }

  /// Records a user's tap on another tab of the bottom bar.
  ///
  /// The bar calls this only for a tap that changes the tab, so tapping the
  /// tab already shown records nothing, and Scan (a route of its own) is left
  /// to the route observer.
  static void recordTabTap(int index) {
    if (index < 0 || index >= tabs.length || tabs[index] == '/scan') return;
    apply(tabs[index]);
  }

  /// Restores [posthogSink]. Test teardown only.
  @visibleForTesting
  static void reset() => apply = posthogSink;
}
