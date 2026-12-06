import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/navigation/app_router.dart';
import 'package:mobile/services/analytics/analytics_screens.dart';

/// Screen names for PostHog `$screen` events.
///
/// The tabs live inside one route (`/`), so the route observer alone
/// would name every tab the same. Tab taps are recorded separately, and the
/// root route is named after the tab it always opens on.
void main() {
  /// Every screen name handed to analytics, in order.
  final screens = <String>[];

  setUp(() {
    screens.clear();
    AnalyticsScreens.apply = screens.add;
  });

  tearDown(AnalyticsScreens.reset);

  test('the root route is named after the first tab', () {
    expect(
      AnalyticsScreens.nameFor(const RouteSettings(name: AppRoutes.home)),
      '/home',
    );
  });

  test('other routes keep their path', () {
    expect(
      AnalyticsScreens.nameFor(const RouteSettings(name: AppRoutes.login)),
      AppRoutes.login,
    );
  });

  test('the startup screen is never a screen view', () {
    // It only covers the first session check; recording it would add a
    // screen nobody chose to visit to every launch.
    expect(
      AnalyticsScreens.nameFor(const RouteSettings(name: AppRoutes.startup)),
      isNull,
    );
  });

  test('a tab tap records that tab', () {
    AnalyticsScreens.recordTabTap(4);

    expect(screens, ['/account']);
  });

  test('Scan is left to the route observer', () {
    // Scan opens the /scan route, which the observer already records.
    AnalyticsScreens.recordTabTap(2);

    expect(screens, isEmpty);
  });

  test('an index outside the bar records nothing', () {
    AnalyticsScreens.recordTabTap(9);

    expect(screens, isEmpty);
  });

  test('one screen name per tab', () {
    expect(AnalyticsScreens.tabs, [
      '/home',
      '/bookings',
      '/scan',
      '/documents',
      '/account',
    ]);
  });
}
