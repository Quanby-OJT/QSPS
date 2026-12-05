import 'package:flutter/material.dart';

/// The Bureau of Quarantine (BOQ) brand palette (RON-268, TOR R076).
///
/// The same colours the web app uses (UI-1): BOQ blue for actions, navy for
/// weight and gold from the BOQ wings as a thin accent. This file and the
/// rest of `lib/core/theme/` are the only places a raw colour value may be
/// written; every widget reads colours from [Theme.of] or [AppColors].
class BoqPalette {
  BoqPalette._();

  // ── Brand ────────────────────────────────────────────────────────────────
  static const Color blue = Color(0xFF1557B0);
  static const Color blueLight = Color(0xFF8AB4F8);
  static const Color navy = Color(0xFF0A2540);
  static const Color navyDeep = Color(0xFF071A2E);
  static const Color navySurface = Color(0xFF0F1A2C);
  static const Color navyCard = Color(0xFF16243A);
  static const Color gold = Color(0xFFF5C542);
  static const Color goldDark = Color(0xFF7A5A00);
  static const Color white = Color(0xFFFFFFFF);
  static const Color black = Color(0xFF000000);
  static const Color ink = Color(0xFF14213D);
  static const Color mist = Color(0xFFF5F7FB);

  // ── Errors ───────────────────────────────────────────────────────────────
  static const Color red = Color(0xFFB42318);
  static const Color redLight = Color(0xFFFFB4AB);
}

/// Semantic colours that Material's [ColorScheme] has no slot for: status
/// tones (paid, pending, cancelled, valid, revoked), brand accents and the
/// few fixed colours a QR code or a camera view needs.
///
/// Read it with `AppColors.of(context)`. A widget tested inside a bare
/// `MaterialApp` (no BOQ theme) still gets the right palette for its
/// brightness, so screens never need a null check.
@immutable
class AppColors extends ThemeExtension<AppColors> {
  const AppColors({
    required this.success,
    required this.onSuccess,
    required this.successContainer,
    required this.onSuccessContainer,
    required this.warning,
    required this.onWarning,
    required this.warningContainer,
    required this.onWarningContainer,
    required this.danger,
    required this.onDanger,
    required this.dangerContainer,
    required this.onDangerContainer,
    required this.info,
    required this.onInfo,
    required this.infoContainer,
    required this.onInfoContainer,
    required this.neutralContainer,
    required this.onNeutralContainer,
    required this.brandNavy,
    required this.onBrandNavy,
    required this.brandGold,
    required this.onBrandGold,
    required this.scrim,
    required this.qrBackground,
    required this.qrForeground,
    required this.cameraBackground,
    required this.onCamera,
    required this.skeletonBase,
    required this.skeletonHighlight,
  });

  // Status: something went right (paid, valid, completed).
  final Color success;
  final Color onSuccess;
  final Color successContainer;
  final Color onSuccessContainer;

  // Status: waiting on someone (pending payment, pending approval).
  final Color warning;
  final Color onWarning;
  final Color warningContainer;
  final Color onWarningContainer;

  // Status: stopped (cancelled, rejected, revoked, expired).
  final Color danger;
  final Color onDanger;
  final Color dangerContainer;
  final Color onDangerContainer;

  // Status: for information only.
  final Color info;
  final Color onInfo;
  final Color infoContainer;
  final Color onInfoContainer;

  // Status: nothing to say (unknown or draft).
  final Color neutralContainer;
  final Color onNeutralContainer;

  // Brand accents.
  final Color brandNavy;
  final Color onBrandNavy;
  final Color brandGold;
  final Color onBrandGold;

  /// Dims what is behind a blocking overlay (e.g. "Booking…").
  final Color scrim;

  /// A QR code is always dark on light, in both themes, so scanners read it.
  final Color qrBackground;
  final Color qrForeground;

  /// The camera preview and what is drawn on top of it.
  final Color cameraBackground;
  final Color onCamera;

  /// Loading placeholders ([AppSkeleton]).
  final Color skeletonBase;
  final Color skeletonHighlight;

  /// Light-theme values. Each `on*` colour passes WCAG AA (4.5:1) on its
  /// pair; `test/core/theme/app_colors_contrast_test.dart` checks it.
  static const AppColors light = AppColors(
    success: Color(0xFF18794E),
    onSuccess: BoqPalette.white,
    successContainer: Color(0xFFDCF5E6),
    onSuccessContainer: Color(0xFF0B5132),
    warning: Color(0xFF8A5A00),
    onWarning: BoqPalette.white,
    warningContainer: Color(0xFFFFF1CC),
    onWarningContainer: Color(0xFF6B4A00),
    danger: BoqPalette.red,
    onDanger: BoqPalette.white,
    dangerContainer: Color(0xFFFDE3E1),
    onDangerContainer: Color(0xFF8C1D18),
    info: BoqPalette.blue,
    onInfo: BoqPalette.white,
    infoContainer: Color(0xFFDCE8FB),
    onInfoContainer: Color(0xFF0B3D82),
    neutralContainer: Color(0xFFE8ECF2),
    onNeutralContainer: Color(0xFF3A4556),
    brandNavy: BoqPalette.navy,
    onBrandNavy: BoqPalette.white,
    brandGold: BoqPalette.gold,
    onBrandGold: BoqPalette.navy,
    scrim: Color(0x66000000),
    qrBackground: BoqPalette.white,
    qrForeground: BoqPalette.black,
    cameraBackground: BoqPalette.black,
    onCamera: BoqPalette.white,
    skeletonBase: Color(0xFFE6EAF1),
    skeletonHighlight: Color(0xFFF4F6FA),
  );

  /// Dark-theme values, on the navy surfaces of the dark theme.
  static const AppColors dark = AppColors(
    success: Color(0xFF5DD39A),
    onSuccess: Color(0xFF06281A),
    successContainer: Color(0xFF0F3D27),
    onSuccessContainer: Color(0xFFA8EBC4),
    warning: BoqPalette.gold,
    onWarning: Color(0xFF2E2200),
    warningContainer: Color(0xFF4A3500),
    onWarningContainer: Color(0xFFFFDF99),
    danger: Color(0xFFFF8A80),
    onDanger: Color(0xFF3D0A06),
    dangerContainer: Color(0xFF5C1611),
    onDangerContainer: BoqPalette.redLight,
    info: BoqPalette.blueLight,
    onInfo: BoqPalette.navy,
    infoContainer: Color(0xFF12345F),
    onInfoContainer: Color(0xFFBBD3FA),
    neutralContainer: Color(0xFF263347),
    onNeutralContainer: Color(0xFFC9D2DF),
    brandNavy: BoqPalette.navyDeep,
    onBrandNavy: Color(0xFFEFF3FA),
    brandGold: BoqPalette.gold,
    onBrandGold: BoqPalette.navy,
    scrim: Color(0x99000000),
    qrBackground: BoqPalette.white,
    qrForeground: BoqPalette.black,
    cameraBackground: BoqPalette.black,
    onCamera: BoqPalette.white,
    skeletonBase: Color(0xFF223047),
    skeletonHighlight: Color(0xFF2C3C56),
  );

  /// The palette of the nearest theme, or the BOQ default for its brightness.
  static AppColors of(BuildContext context) {
    final theme = Theme.of(context);
    return theme.extension<AppColors>() ??
        (theme.brightness == Brightness.dark ? dark : light);
  }

  @override
  AppColors copyWith({
    Color? success,
    Color? onSuccess,
    Color? successContainer,
    Color? onSuccessContainer,
    Color? warning,
    Color? onWarning,
    Color? warningContainer,
    Color? onWarningContainer,
    Color? danger,
    Color? onDanger,
    Color? dangerContainer,
    Color? onDangerContainer,
    Color? info,
    Color? onInfo,
    Color? infoContainer,
    Color? onInfoContainer,
    Color? neutralContainer,
    Color? onNeutralContainer,
    Color? brandNavy,
    Color? onBrandNavy,
    Color? brandGold,
    Color? onBrandGold,
    Color? scrim,
    Color? qrBackground,
    Color? qrForeground,
    Color? cameraBackground,
    Color? onCamera,
    Color? skeletonBase,
    Color? skeletonHighlight,
  }) {
    return AppColors(
      success: success ?? this.success,
      onSuccess: onSuccess ?? this.onSuccess,
      successContainer: successContainer ?? this.successContainer,
      onSuccessContainer: onSuccessContainer ?? this.onSuccessContainer,
      warning: warning ?? this.warning,
      onWarning: onWarning ?? this.onWarning,
      warningContainer: warningContainer ?? this.warningContainer,
      onWarningContainer: onWarningContainer ?? this.onWarningContainer,
      danger: danger ?? this.danger,
      onDanger: onDanger ?? this.onDanger,
      dangerContainer: dangerContainer ?? this.dangerContainer,
      onDangerContainer: onDangerContainer ?? this.onDangerContainer,
      info: info ?? this.info,
      onInfo: onInfo ?? this.onInfo,
      infoContainer: infoContainer ?? this.infoContainer,
      onInfoContainer: onInfoContainer ?? this.onInfoContainer,
      neutralContainer: neutralContainer ?? this.neutralContainer,
      onNeutralContainer: onNeutralContainer ?? this.onNeutralContainer,
      brandNavy: brandNavy ?? this.brandNavy,
      onBrandNavy: onBrandNavy ?? this.onBrandNavy,
      brandGold: brandGold ?? this.brandGold,
      onBrandGold: onBrandGold ?? this.onBrandGold,
      scrim: scrim ?? this.scrim,
      qrBackground: qrBackground ?? this.qrBackground,
      qrForeground: qrForeground ?? this.qrForeground,
      cameraBackground: cameraBackground ?? this.cameraBackground,
      onCamera: onCamera ?? this.onCamera,
      skeletonBase: skeletonBase ?? this.skeletonBase,
      skeletonHighlight: skeletonHighlight ?? this.skeletonHighlight,
    );
  }

  @override
  AppColors lerp(ThemeExtension<AppColors>? other, double t) {
    if (other is! AppColors) return this;
    Color l(Color a, Color b) => Color.lerp(a, b, t)!;
    return AppColors(
      success: l(success, other.success),
      onSuccess: l(onSuccess, other.onSuccess),
      successContainer: l(successContainer, other.successContainer),
      onSuccessContainer: l(onSuccessContainer, other.onSuccessContainer),
      warning: l(warning, other.warning),
      onWarning: l(onWarning, other.onWarning),
      warningContainer: l(warningContainer, other.warningContainer),
      onWarningContainer: l(onWarningContainer, other.onWarningContainer),
      danger: l(danger, other.danger),
      onDanger: l(onDanger, other.onDanger),
      dangerContainer: l(dangerContainer, other.dangerContainer),
      onDangerContainer: l(onDangerContainer, other.onDangerContainer),
      info: l(info, other.info),
      onInfo: l(onInfo, other.onInfo),
      infoContainer: l(infoContainer, other.infoContainer),
      onInfoContainer: l(onInfoContainer, other.onInfoContainer),
      neutralContainer: l(neutralContainer, other.neutralContainer),
      onNeutralContainer: l(onNeutralContainer, other.onNeutralContainer),
      brandNavy: l(brandNavy, other.brandNavy),
      onBrandNavy: l(onBrandNavy, other.onBrandNavy),
      brandGold: l(brandGold, other.brandGold),
      onBrandGold: l(onBrandGold, other.onBrandGold),
      scrim: l(scrim, other.scrim),
      qrBackground: l(qrBackground, other.qrBackground),
      qrForeground: l(qrForeground, other.qrForeground),
      cameraBackground: l(cameraBackground, other.cameraBackground),
      onCamera: l(onCamera, other.onCamera),
      skeletonBase: l(skeletonBase, other.skeletonBase),
      skeletonHighlight: l(skeletonHighlight, other.skeletonHighlight),
    );
  }
}

/// The tone of a status chip, banner or toast.
enum StatusTone { good, waiting, bad, info, neutral }

/// A background and the text/icon colour drawn on it.
typedef ToneColors = ({Color background, Color foreground, Color solid});

extension AppColorsTones on AppColors {
  /// The container pair for [tone]: a soft background and AA-contrast text.
  ToneColors tone(StatusTone tone) => switch (tone) {
    StatusTone.good => (
      background: successContainer,
      foreground: onSuccessContainer,
      solid: success,
    ),
    StatusTone.waiting => (
      background: warningContainer,
      foreground: onWarningContainer,
      solid: warning,
    ),
    StatusTone.bad => (
      background: dangerContainer,
      foreground: onDangerContainer,
      solid: danger,
    ),
    StatusTone.info => (
      background: infoContainer,
      foreground: onInfoContainer,
      solid: info,
    ),
    StatusTone.neutral => (
      background: neutralContainer,
      foreground: onNeutralContainer,
      solid: onNeutralContainer,
    ),
  };
}
