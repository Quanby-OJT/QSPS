import 'dart:io';

import 'package:flutter/cupertino.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/navigation/app_page.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/core/theme/flex_theme_config.dart';

/// The one page transition every route uses.
void main() {
  Future<GoRouter> pump(
    WidgetTester tester, {
    TargetPlatform platform = TargetPlatform.android,
    bool reduceMotion = false,
  }) async {
    final router = GoRouter(
      routes: [
        GoRoute(
          path: '/',
          pageBuilder: (context, state) => appPage(
            state,
            Scaffold(
              body: Builder(
                builder: (context) => TextButton(
                  onPressed: () => context.push('/next'),
                  child: const Text('OPEN'),
                ),
              ),
            ),
          ),
        ),
        GoRoute(
          path: '/next',
          pageBuilder: (context, state) => appPage(
            state,
            Scaffold(appBar: AppBar(), body: const Text('NEXT')),
          ),
        ),
      ],
    );
    addTearDown(router.dispose);
    if (reduceMotion) {
      tester.platformDispatcher.accessibilityFeaturesTestValue =
          const FakeAccessibilityFeatures(disableAnimations: true);
      addTearDown(
        tester.platformDispatcher.clearAccessibilityFeaturesTestValue,
      );
    }
    await tester.pumpWidget(
      MaterialApp.router(
        theme: FlexThemeConfig.light().copyWith(platform: platform),
        routerConfig: router,
      ),
    );
    return router;
  }

  testWidgets('a page is named after its route path', (tester) async {
    final router = await pump(tester);
    await tester.tap(find.text('OPEN'));
    await tester.pumpAndSettle();

    final page = router.routerDelegate.currentConfiguration.matches.last;
    expect(page.matchedLocation, '/next');
    final route = ModalRoute.of(tester.element(find.text('NEXT')))!;
    expect(route.settings.name, '/next');
    expect(route.settings, isA<AppPage<void>>());
  });

  testWidgets('Android: a short fade and rise, timed by AppMotion', (
    tester,
  ) async {
    await pump(tester);
    await tester.tap(find.text('OPEN'));
    await tester.pump();
    await tester.pump(AppMotion.durationStandard ~/ 2);

    final fade = tester.widget<FadeTransition>(
      find
          .ancestor(
            of: find.text('NEXT'),
            matching: find.byType(FadeTransition),
          )
          .first,
    );
    expect(fade.opacity.value, inExclusiveRange(0, 1));

    await tester.pumpAndSettle();
    expect(find.text('NEXT'), findsOneWidget);
  });

  testWidgets('iOS keeps the native slide, so swipe-back works', (
    tester,
  ) async {
    await pump(tester, platform: TargetPlatform.iOS);
    await tester.tap(find.text('OPEN'));
    await tester.pumpAndSettle();

    expect(find.byType(CupertinoPageTransition), findsWidgets);

    // Drag from the left edge to go back.
    final gesture = await tester.startGesture(const Offset(5, 300));
    await gesture.moveBy(const Offset(400, 0));
    await gesture.up();
    await tester.pumpAndSettle();

    expect(find.text('NEXT'), findsNothing);
    expect(find.text('OPEN'), findsOneWidget);
  });

  testWidgets('with reduced motion, Android switches without animating', (
    tester,
  ) async {
    await pump(tester, reduceMotion: true);
    await tester.tap(find.text('OPEN'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 1));

    expect(
      find.ancestor(
        of: find.text('NEXT'),
        matching: find.byType(SlideTransition),
      ),
      findsNothing,
    );
  });

  test(
    'every route uses the shared page (no plain builder in route files)',
    () {
      final routeFiles = [
        File('lib/core/navigation/app_router.dart'),
        ...Directory('lib/features')
            .listSync(recursive: true)
            .whereType<File>()
            .where((f) => f.path.endsWith('_routes.dart')),
      ];
      final plain = RegExp(r'(?<![A-Za-z])builder: \(context, state\)');
      final hits = <String>[];
      for (final file in routeFiles) {
        final lines = file.readAsLinesSync();
        for (var i = 0; i < lines.length; i++) {
          if (plain.hasMatch(lines[i])) hits.add('${file.path}:${i + 1}');
        }
      }
      expect(routeFiles.length, greaterThan(2));
      expect(hits, isEmpty, reason: hits.join('\n'));
    },
  );
}
