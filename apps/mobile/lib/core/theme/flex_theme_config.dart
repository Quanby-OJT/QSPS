import 'package:flex_color_scheme/flex_color_scheme.dart';
import 'package:flutter/material.dart';
import 'package:mobile/core/theme/app_colors.dart';
import 'package:mobile/core/theme/app_styles.dart';

/// Builds the single BOQ-branded theme (RON-268) in light and dark.
///
/// There is no colour picker: the brand is fixed. Users choose only System,
/// Light or Dark (see [ThemeController]).
class FlexThemeConfig {
  FlexThemeConfig._();

  static const ThemeMode defaultThemeMode = ThemeMode.system;

  static const FlexSchemeColor _lightColors = FlexSchemeColor(
    primary: BoqPalette.blue,
    primaryContainer: Color(0xFFD6E3FA),
    secondary: BoqPalette.navy,
    secondaryContainer: Color(0xFFDCE3EE),
    tertiary: BoqPalette.goldDark,
    tertiaryContainer: Color(0xFFFFEDB8),
    error: BoqPalette.red,
    errorContainer: Color(0xFFFDE3E1),
  );

  static const FlexSchemeColor _darkColors = FlexSchemeColor(
    primary: BoqPalette.blueLight,
    primaryContainer: Color(0xFF1B3F73),
    secondary: Color(0xFFB7C6DD),
    secondaryContainer: Color(0xFF263B5A),
    tertiary: BoqPalette.gold,
    tertiaryContainer: Color(0xFF5A4300),
    error: BoqPalette.redLight,
    errorContainer: Color(0xFF8C1D18),
  );

  static const FlexSubThemesData _subThemes = FlexSubThemesData(
    defaultRadius: AppRadii.medium,
    filledButtonRadius: AppRadii.small,
    elevatedButtonRadius: AppRadii.small,
    outlinedButtonRadius: AppRadii.small,
    textButtonRadius: AppRadii.small,
    inputDecoratorRadius: AppRadii.small,
    dialogRadius: AppRadii.large,
    bottomSheetRadius: AppRadii.large,
    chipRadius: AppRadii.pill,
    snackBarRadius: AppRadii.medium,
    snackBarElevation: 2,
    useM2StyleDividerInM3: true,
  );

  /// The light BOQ theme.
  static ThemeData light() {
    return FlexThemeData.light(
      colors: _lightColors,
      useMaterial3: true,
      appBarStyle: FlexAppBarStyle.surface,
      surfaceMode: FlexSurfaceMode.levelSurfacesLowScaffold,
      blendLevel: 2,
      onPrimary: BoqPalette.white,
      onSecondary: BoqPalette.white,
      onSurface: BoqPalette.ink,
      scaffoldBackground: BoqPalette.mist,
      subThemesData: _subThemes,
      fontFamily: AppTypography.fontFamily,
      visualDensity: VisualDensity.standard,
      extensions: const <ThemeExtension<dynamic>>[AppColors.light],
    );
  }

  /// The dark BOQ theme, on navy surfaces like the web app's dark mode.
  static ThemeData dark() {
    return FlexThemeData.dark(
      colors: _darkColors,
      useMaterial3: true,
      appBarStyle: FlexAppBarStyle.surface,
      surfaceMode: FlexSurfaceMode.levelSurfacesLowScaffold,
      blendLevel: 6,
      onPrimary: BoqPalette.navy,
      surface: BoqPalette.navyCard,
      scaffoldBackground: BoqPalette.navySurface,
      subThemesData: _subThemes,
      fontFamily: AppTypography.fontFamily,
      visualDensity: VisualDensity.standard,
      extensions: const <ThemeExtension<dynamic>>[AppColors.dark],
    );
  }
}
