import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/flex_theme_config.dart';
import 'package:mobile/features/onboarding/presentation/providers/onboarding_provider.dart';
import 'package:mobile/features/onboarding/presentation/screens/onboarding_screen.dart';
import 'package:mobile/services/storage/theme_storage_service.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  test('onboarding is about booking, paying, certificates and verifying', () {
    final titles = OnboardingScreen.pages.map((p) => p.title).toList();
    expect(titles, hasLength(4));
    expect(titles[0], contains('Book'));
    expect(titles[1], contains('Pay'));
    expect(titles[2], contains('certificate'));
    expect(titles[3], contains('Verify'));
  });

  for (final (name, theme) in [
    ('light', FlexThemeConfig.light()),
    ('dark', FlexThemeConfig.dark()),
  ]) {
    testWidgets('renders on a small phone in $name and Skip finishes it', (
      tester,
    ) async {
      tester.view.physicalSize = const Size(720, 1280); // 360 x 640 dp
      tester.view.devicePixelRatio = 2;
      addTearDown(tester.view.reset);

      SharedPreferences.setMockInitialValues({});
      final prefs = await SharedPreferences.getInstance();
      final container = ProviderContainer(
        overrides: [sharedPreferencesProvider.overrideWithValue(prefs)],
      );
      addTearDown(container.dispose);

      await tester.pumpWidget(
        UncontrolledProviderScope(
          container: container,
          child: MaterialApp(theme: theme, home: const OnboardingScreen()),
        ),
      );
      await tester.pumpAndSettle();

      expect(tester.takeException(), isNull);
      expect(find.text('Bureau of Quarantine'), findsWidgets);
      expect(find.text(OnboardingScreen.pages.first.title), findsOneWidget);
      expect(container.read(hasCompletedOnboardingProvider), isFalse);

      await tester.tap(find.text('Skip'));
      await tester.pumpAndSettle();
      expect(container.read(hasCompletedOnboardingProvider), isTrue);
    });
  }
}
