import 'package:flutter/material.dart';
import 'package:mobile/core/theme/flex_theme_config.dart';
import 'package:mobile/services/storage/theme_storage_service.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'theme_provider.g.dart';

/// State class holding the current theme configuration.
///
/// Only the mode is a choice (System, Light, Dark). The BOQ palette is fixed
/// (RON-268 removed the template's colour picker).
class ThemeState {
  const ThemeState({required this.themeMode});

  final ThemeMode themeMode;

  /// Creates a default theme state.
  factory ThemeState.defaults() =>
      const ThemeState(themeMode: FlexThemeConfig.defaultThemeMode);

  /// Creates a copy with the given fields replaced.
  ThemeState copyWith({ThemeMode? themeMode}) {
    return ThemeState(themeMode: themeMode ?? this.themeMode);
  }

  @override
  bool operator ==(Object other) {
    if (identical(this, other)) return true;
    return other is ThemeState && other.themeMode == themeMode;
  }

  @override
  int get hashCode => themeMode.hashCode;
}

/// Provider for the theme state with persistence.
@Riverpod(keepAlive: true)
class ThemeController extends _$ThemeController {
  late ThemeStorageService _storageService;

  @override
  ThemeState build() {
    _storageService = ref.watch(themeStorageServiceProvider);

    return ThemeState(
      themeMode:
          _storageService.getThemeMode() ?? FlexThemeConfig.defaultThemeMode,
    );
  }

  /// Sets the theme mode and persists the preference.
  Future<void> setThemeMode(ThemeMode mode) async {
    await _storageService.setThemeMode(mode);
    state = state.copyWith(themeMode: mode);
  }

  /// Resets all theme preferences to defaults.
  Future<void> resetToDefaults() async {
    await _storageService.clearPreferences();
    state = ThemeState.defaults();
  }
}

/// Provider for the current theme mode.
@riverpod
ThemeMode themeMode(Ref ref) {
  return ref.watch(themeControllerProvider).themeMode;
}

/// The light BOQ theme.
@Riverpod(keepAlive: true)
ThemeData lightTheme(Ref ref) => FlexThemeConfig.light();

/// The dark BOQ theme.
@Riverpod(keepAlive: true)
ThemeData darkTheme(Ref ref) => FlexThemeConfig.dark();

/// Provider that returns a display name for the current theme mode.
@riverpod
String themeModeDisplayName(Ref ref) {
  final mode = ref.watch(themeModeProvider);
  return switch (mode) {
    ThemeMode.system => 'System',
    ThemeMode.light => 'Light',
    ThemeMode.dark => 'Dark',
  };
}
