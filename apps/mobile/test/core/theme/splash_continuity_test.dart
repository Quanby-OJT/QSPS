import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/app_colors.dart';
import 'package:mobile/core/theme/flex_theme_config.dart';
import 'package:mobile/core/widgets/startup_screen.dart';
import 'package:mobile/shared/widgets/brand_logo.dart';

String _hex(Color c) =>
    '#${(c.toARGB32() & 0xFFFFFF).toRadixString(16).padLeft(6, '0').toUpperCase()}';

/// Automatable part: the native splash, the Android window
/// background and the first Flutter screen share one colour per theme, so
/// cold start shows no white flash. The device check is Ronnie's.
void main() {
  test('the themes use the splash colours as scaffold background', () {
    expect(FlexThemeConfig.light().scaffoldBackgroundColor, BoqPalette.mist);
    expect(
      FlexThemeConfig.dark().scaffoldBackgroundColor,
      BoqPalette.navySurface,
    );
  });

  test('pubspec splash and Android window colours match the theme', () {
    final pubspec = File('pubspec.yaml').readAsStringSync();
    final light = _hex(BoqPalette.mist);
    final dark = _hex(BoqPalette.navySurface);
    expect(pubspec, contains('color: "$light"'));
    expect(pubspec, contains('color_dark: "$dark"'));

    String res(String path) =>
        File('android/app/src/main/res/$path').readAsStringSync();
    expect(res('values/colors.xml'), contains(light));
    expect(res('values-night/colors.xml'), contains(dark));
    for (final styles in [
      'values/styles.xml',
      'values-night/styles.xml',
      'values-v31/styles.xml',
      'values-night-v31/styles.xml',
    ]) {
      expect(
        res(styles),
        contains('@color/app_window_background'),
        reason: styles,
      );
    }
  });

  for (final theme in [FlexThemeConfig.light(), FlexThemeConfig.dark()]) {
    testWidgets('startup screen shows the logo on the splash colour '
        '(${theme.brightness.name})', (tester) async {
      await tester.pumpWidget(
        MaterialApp(theme: theme, home: const StartupScreen()),
      );
      expect(find.byType(BrandLogo), findsOneWidget);
      expect(find.byType(CircularProgressIndicator), findsNothing);
      final scaffold = tester.widget<Scaffold>(find.byType(Scaffold));
      expect(scaffold.backgroundColor, isNull); // theme scaffold colour
    });
  }
}
