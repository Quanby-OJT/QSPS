import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/theme_provider.dart';
import 'package:mobile/services/storage/theme_storage_service.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  Future<ProviderContainer> containerWith(Map<String, Object> saved) async {
    SharedPreferences.setMockInitialValues(saved);
    final prefs = await SharedPreferences.getInstance();
    final container = ProviderContainer(
      overrides: [sharedPreferencesProvider.overrideWithValue(prefs)],
    );
    addTearDown(container.dispose);
    return container;
  }

  test('defaults to System and only offers System, Light and Dark', () async {
    final container = await containerWith({});
    expect(container.read(themeModeProvider), ThemeMode.system);

    for (final mode in ThemeMode.values) {
      await container.read(themeControllerProvider.notifier).setThemeMode(mode);
      expect(container.read(themeModeProvider), mode);
    }
  });

  test('a colour saved by the old picker is ignored and cleared', () async {
    final container = await containerWith({
      'theme_mode': 'dark',
      'color_scheme': 'purple',
    });
    expect(container.read(themeModeProvider), ThemeMode.dark);

    await container.read(themeControllerProvider.notifier).resetToDefaults();
    final prefs = await SharedPreferences.getInstance();
    expect(prefs.getString('color_scheme'), isNull);
    expect(container.read(themeModeProvider), ThemeMode.system);
  });
}
