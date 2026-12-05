import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/core/theme/flex_theme_config.dart';
import 'package:mobile/shared/widgets/app_motion.dart';

/// RON-272: wizard steps, success moments and heroes animate, and stay still
/// when the user asked for less motion.
void main() {
  void reduceMotion(WidgetTester tester) {
    tester.platformDispatcher.accessibilityFeaturesTestValue =
        const FakeAccessibilityFeatures(disableAnimations: true);
    addTearDown(tester.platformDispatcher.clearAccessibilityFeaturesTestValue);
  }

  Widget app(Widget child) => MaterialApp(
    theme: FlexThemeConfig.light(),
    home: Scaffold(body: child),
  );

  group('AppStepSwitcher', () {
    Widget switcher(int step) =>
        app(AppStepSwitcher(step: step, child: Text('STEP $step')));

    testWidgets('fades the next step in', (tester) async {
      await tester.pumpWidget(switcher(0));
      await tester.pumpWidget(switcher(1));
      await tester.pump(AppMotion.durationStandard ~/ 2);

      final fade = tester.widget<FadeTransition>(
        find
            .ancestor(
              of: find.text('STEP 1'),
              matching: find.byType(FadeTransition),
            )
            .first,
      );
      expect(fade.opacity.value, inExclusiveRange(0, 1));
      // Only the new step takes space while they cross.
      expect(find.text('STEP 0'), findsNothing);

      await tester.pumpAndSettle();
      expect(find.text('STEP 1'), findsOneWidget);
    });

    testWidgets('going back slides in from the other side', (tester) async {
      await tester.pumpWidget(switcher(2));
      await tester.pumpWidget(switcher(1));
      await tester.pump(AppMotion.durationStandard ~/ 2);

      final slide = tester.widget<SlideTransition>(
        find
            .ancestor(
              of: find.text('STEP 1'),
              matching: find.byType(SlideTransition),
            )
            .first,
      );
      expect(slide.position.value.dx, lessThan(0));
      await tester.pumpAndSettle();
    });

    testWidgets('with reduced motion, the step changes at once', (
      tester,
    ) async {
      reduceMotion(tester);
      await tester.pumpWidget(switcher(0));
      await tester.pumpWidget(switcher(1));
      await tester.pump();

      final fade = tester.widget<FadeTransition>(
        find
            .ancestor(
              of: find.text('STEP 1'),
              matching: find.byType(FadeTransition),
            )
            .first,
      );
      expect(fade.opacity.value, 1);
      expect(find.text('STEP 0'), findsNothing);
    });
  });

  group('SuccessCheck', () {
    ScaleTransition scaleOf(WidgetTester tester) => tester.widget(
      find.descendant(
        of: find.byType(SuccessCheck),
        matching: find.byType(ScaleTransition),
      ),
    );

    testWidgets('pops in once', (tester) async {
      await tester.pumpWidget(app(const SuccessCheck(label: 'Paid')));
      await tester.pump(const Duration(milliseconds: 50));
      expect(scaleOf(tester).scale.value, lessThan(1));

      await tester.pumpAndSettle();
      expect(scaleOf(tester).scale.value, 1);
      expect(find.bySemanticsLabel('Paid'), findsOneWidget);
    });

    testWidgets('with reduced motion, it is simply shown', (tester) async {
      reduceMotion(tester);
      await tester.pumpWidget(app(const SuccessCheck()));
      await tester.pump();

      expect(scaleOf(tester).scale.value, 1);
      expect(tester.hasRunningAnimations, isFalse);
    });
  });

  group('AppHero', () {
    testWidgets('flies between routes', (tester) async {
      await tester.pumpWidget(app(const AppHero(tag: 'h', child: Text('H'))));
      expect(tester.widget<HeroMode>(find.byType(HeroMode)).enabled, isTrue);
      expect(find.byType(Hero), findsOneWidget);
    });

    testWidgets('stays put with reduced motion', (tester) async {
      reduceMotion(tester);
      await tester.pumpWidget(app(const AppHero(tag: 'h', child: Text('H'))));
      expect(tester.widget<HeroMode>(find.byType(HeroMode)).enabled, isFalse);
    });
  });
}
