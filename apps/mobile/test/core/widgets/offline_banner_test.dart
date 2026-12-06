import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/network/network_status.dart';
import 'package:mobile/core/theme/flex_theme_config.dart';
import 'package:mobile/core/widgets/demo_mode_banner.dart';
import 'package:mobile/core/widgets/offline_banner.dart';
import 'package:mobile/features/bookings/presentation/widgets/wizard_common.dart';
import 'package:mobile/features/home/data/demo_mode.dart';

const bannerText = "You're offline. Showing what was saved on this phone.";
const noteText =
    "You're offline. This needs a connection; try again when you're back "
    'online.';

/// A connectivity source the test drives.
class FakeConnectivity implements ConnectivitySource {
  FakeConnectivity(this.initial);

  final bool initial;
  final controller = StreamController<bool>.broadcast();

  @override
  Future<bool> hasNetwork() async => initial;

  @override
  Stream<bool> get changes => controller.stream;
}

Future<void> pumpFrame(
  WidgetTester tester, {
  required ConnectivitySource connectivity,
  bool demo = false,
  ThemeData? theme,
  Widget home = const Scaffold(body: Center(child: Text('SCREEN'))),
}) async {
  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        connectivitySourceProvider.overrideWithValue(connectivity),
        demoModeProvider.overrideWith(
          (ref) async => DemoModeStatus(enabled: demo),
        ),
      ],
      child: MaterialApp(
        theme: theme ?? FlexThemeConfig.light(),
        // As in App: demo banner on top, offline banner below it.
        builder: (context, child) =>
            DemoModeFrame(child: OfflineFrame(child: child!)),
        home: home,
      ),
    ),
  );
  await tester.pumpAndSettle();
}

void main() {
  group('the offline banner', () {
    testWidgets('is hidden while online', (tester) async {
      await pumpFrame(tester, connectivity: FakeConnectivity(true));

      expect(find.byType(OfflineBanner), findsNothing);
      expect(find.text('SCREEN'), findsOneWidget);
    });

    testWidgets('shows above the screen with no network, and goes when the '
        'phone reconnects', (tester) async {
      final connectivity = FakeConnectivity(true);
      await pumpFrame(tester, connectivity: connectivity);

      connectivity.controller.add(false);
      await tester.pumpAndSettle();

      expect(find.text(bannerText), findsOneWidget);
      expect(
        tester.getBottomLeft(find.byType(OfflineBanner)).dy,
        lessThanOrEqualTo(tester.getTopLeft(find.byType(Scaffold)).dy),
      );

      connectivity.controller.add(true);
      await tester.pumpAndSettle();
      expect(find.byType(OfflineBanner), findsNothing);
    });

    testWidgets('stacks under the demo banner instead of covering it', (
      tester,
    ) async {
      await pumpFrame(
        tester,
        connectivity: FakeConnectivity(false),
        demo: true,
      );

      final demo = find.byType(DemoModeBanner);
      final offline = find.byType(OfflineBanner);
      expect(demo, findsOneWidget);
      expect(offline, findsOneWidget);
      expect(
        tester.getBottomLeft(demo).dy,
        lessThanOrEqualTo(tester.getTopLeft(offline).dy),
      );
      expect(
        tester.getBottomLeft(offline).dy,
        lessThanOrEqualTo(tester.getTopLeft(find.byType(Scaffold)).dy),
      );
    });

    testWidgets('going offline keeps the client where they were', (
      tester,
    ) async {
      final connectivity = FakeConnectivity(true);
      await pumpFrame(
        tester,
        connectivity: connectivity,
        home: Builder(
          builder: (context) => Scaffold(
            body: TextButton(
              onPressed: () => Navigator.of(context).push(
                MaterialPageRoute<void>(
                  builder: (_) => const Scaffold(body: Text('DETAIL')),
                ),
              ),
              child: const Text('OPEN'),
            ),
          ),
        ),
      );
      await tester.tap(find.text('OPEN'));
      await tester.pumpAndSettle();
      expect(find.text('DETAIL'), findsOneWidget);

      connectivity.controller.add(false);
      await tester.pumpAndSettle();

      expect(find.text(bannerText), findsOneWidget);
      expect(find.text('DETAIL'), findsOneWidget);
    });

    testWidgets('both banners are read out when stacked', (tester) async {
      final handle = tester.ensureSemantics();
      await pumpFrame(
        tester,
        connectivity: FakeConnectivity(false),
        demo: true,
      );

      expect(
        tester.getSemantics(find.byType(DemoModeBanner)),
        isSemantics(isLiveRegion: true),
      );
      expect(
        tester.getSemantics(find.byType(OfflineBanner)),
        isSemantics(label: bannerText, isLiveRegion: true),
      );
      handle.dispose();
    });

    testWidgets('is read out by screen readers', (tester) async {
      final handle = tester.ensureSemantics();
      await pumpFrame(tester, connectivity: FakeConnectivity(false));

      expect(
        tester.getSemantics(find.byType(OfflineBanner)),
        isSemantics(label: bannerText, isLiveRegion: true),
      );
      handle.dispose();
    });

    for (final (name, theme) in [
      ('light', FlexThemeConfig.light()),
      ('dark', FlexThemeConfig.dark()),
    ]) {
      testWidgets('meets the accessibility guidelines ($name)', (tester) async {
        final handle = tester.ensureSemantics();
        await pumpFrame(
          tester,
          connectivity: FakeConnectivity(false),
          theme: theme,
        );

        await expectLater(tester, meetsGuideline(textContrastGuideline));
        await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
        await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
        handle.dispose();
      });
    }
  });

  group('write actions offline', () {
    Widget actions({required bool needsConnection, VoidCallback? onNext}) =>
        Scaffold(
          body: Padding(
            padding: const EdgeInsets.all(16),
            child: WizardActions(
              onNext: onNext ?? () {},
              nextLabel: 'Confirm booking',
              needsConnection: needsConnection,
            ),
          ),
        );

    FilledButton nextButton(WidgetTester tester) =>
        tester.widget<FilledButton>(find.byType(FilledButton));

    testWidgets('a confirm that needs the server is disabled and explained', (
      tester,
    ) async {
      await pumpFrame(
        tester,
        connectivity: FakeConnectivity(false),
        home: actions(needsConnection: true),
      );

      expect(nextButton(tester).onPressed, isNull);
      expect(find.text(noteText), findsOneWidget);
    });

    testWidgets('the same confirm works online', (tester) async {
      var pressed = 0;
      await pumpFrame(
        tester,
        connectivity: FakeConnectivity(true),
        home: actions(needsConnection: true, onNext: () => pressed++),
      );

      expect(find.text(noteText), findsNothing);
      await tester.tap(find.text('Confirm booking'));
      expect(pressed, 1);
    });

    testWidgets('a step that stays on the phone is not blocked', (
      tester,
    ) async {
      await pumpFrame(
        tester,
        connectivity: FakeConnectivity(false),
        home: actions(needsConnection: false),
      );

      expect(nextButton(tester).onPressed, isNotNull);
    });

    testWidgets('ensureOnline says why and stops the action', (tester) async {
      var opened = 0;
      await pumpFrame(
        tester,
        connectivity: FakeConnectivity(false),
        home: Scaffold(
          body: Builder(
            builder: (context) => TextButton(
              onPressed: () {
                if (ensureOnline(context)) opened++;
              },
              child: const Text('Book'),
            ),
          ),
        ),
      );

      await tester.tap(find.text('Book'));
      await tester.pump();

      expect(opened, 0);
      expect(find.text("You're offline"), findsOneWidget);
      expect(find.text(noteText), findsOneWidget);
    });

    testWidgets('ensureOnline lets the action go ahead online', (tester) async {
      var opened = 0;
      await pumpFrame(
        tester,
        connectivity: FakeConnectivity(true),
        home: Scaffold(
          body: Builder(
            builder: (context) => TextButton(
              onPressed: () {
                if (ensureOnline(context)) opened++;
              },
              child: const Text('Book'),
            ),
          ),
        ),
      );

      await tester.tap(find.text('Book'));
      await tester.pump();
      expect(opened, 1);
    });
  });
}
