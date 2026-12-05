import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/debug/design_system_screen.dart';
import 'package:mobile/core/theme/flex_theme_config.dart';

void main() {
  // RON-268 AC4: every component renders in light and dark without errors.
  for (final (name, theme) in [
    ('light', FlexThemeConfig.light()),
    ('dark', FlexThemeConfig.dark()),
  ]) {
    testWidgets('design-system gallery renders in $name', (tester) async {
      tester.view.physicalSize = const Size(1080, 2400);
      tester.view.devicePixelRatio = 2.0;
      addTearDown(tester.view.reset);

      await tester.pumpWidget(
        MaterialApp(
          theme: theme,
          home: const Scaffold(body: DesignSystemGallery()),
        ),
      );
      await tester.pump();

      expect(tester.takeException(), isNull);
      expect(find.text('Colour'), findsOneWidget);
      expect(find.text('Status chips'), findsOneWidget);

      // Scroll through the whole gallery so every section builds.
      await tester.dragUntilVisible(
        find.text('Text field'),
        find.byType(ListView),
        const Offset(0, -300),
      );
      expect(tester.takeException(), isNull);
    });
  }

  testWidgets('the debug page has a Light and a Dark tab', (tester) async {
    await tester.pumpWidget(const MaterialApp(home: DesignSystemScreen()));
    await tester.pump();
    expect(find.text('Light'), findsOneWidget);
    expect(find.text('Dark'), findsOneWidget);
    await tester.tap(find.text('Dark'));
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
  });
}
