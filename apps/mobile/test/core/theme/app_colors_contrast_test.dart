import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/app_colors.dart';
import 'package:mobile/core/theme/flex_theme_config.dart';
import 'package:mobile/features/history/presentation/widgets/history_widgets.dart';

/// WCAG 2.1 contrast ratio between two opaque colours.
double contrast(Color a, Color b) {
  final la = a.computeLuminance();
  final lb = b.computeLuminance();
  final hi = la > lb ? la : lb;
  final lo = la > lb ? lb : la;
  return (hi + 0.05) / (lo + 0.05);
}

void main() {
  // RON-268 AC2: status colours come from tokens and pass AA (4.5:1).
  for (final (name, colors) in [
    ('light', AppColors.light),
    ('dark', AppColors.dark),
  ]) {
    group('$name status tokens', () {
      final pairs = <String, (Color, Color)>{
        'success': (colors.success, colors.onSuccess),
        'successContainer': (
          colors.successContainer,
          colors.onSuccessContainer,
        ),
        'warning': (colors.warning, colors.onWarning),
        'warningContainer': (
          colors.warningContainer,
          colors.onWarningContainer,
        ),
        'danger': (colors.danger, colors.onDanger),
        'dangerContainer': (colors.dangerContainer, colors.onDangerContainer),
        'info': (colors.info, colors.onInfo),
        'infoContainer': (colors.infoContainer, colors.onInfoContainer),
        'neutralContainer': (
          colors.neutralContainer,
          colors.onNeutralContainer,
        ),
        'brandNavy': (colors.brandNavy, colors.onBrandNavy),
        'brandGold': (colors.brandGold, colors.onBrandGold),
        'qr': (colors.qrBackground, colors.qrForeground),
        'camera': (colors.cameraBackground, colors.onCamera),
      };
      pairs.forEach((pair, value) {
        test('$pair passes AA', () {
          expect(
            contrast(value.$1, value.$2),
            greaterThanOrEqualTo(4.5),
            reason: '$name $pair',
          );
        });
      });

      for (final tone in StatusTone.values) {
        test('chip tone ${tone.name} passes AA', () {
          final t = colors.tone(tone);
          expect(
            contrast(t.background, t.foreground),
            greaterThanOrEqualTo(4.5),
          );
        });
      }
    });
  }

  test('paid, pending, cancelled, valid and revoked map to theme tones', () {
    expect(bookingTone('paid'), StatusTone.good);
    expect(bookingTone('pending_payment'), StatusTone.waiting);
    expect(bookingTone('cancelled'), StatusTone.bad);
    expect(documentTone('valid'), StatusTone.good);
    expect(documentTone('revoked'), StatusTone.bad);
  });

  test('both themes carry the status palette and the brand font', () {
    final light = FlexThemeConfig.light();
    final dark = FlexThemeConfig.dark();
    expect(light.extension<AppColors>(), AppColors.light);
    expect(dark.extension<AppColors>(), AppColors.dark);
    expect(light.brightness, Brightness.light);
    expect(dark.brightness, Brightness.dark);
    expect(light.textTheme.bodyMedium?.fontFamily, 'NotoSans');
    expect(dark.textTheme.bodyMedium?.fontFamily, 'NotoSans');
  });

  test('theme primary text passes AA on its surfaces', () {
    for (final theme in [FlexThemeConfig.light(), FlexThemeConfig.dark()]) {
      final s = theme.colorScheme;
      expect(contrast(s.primary, s.onPrimary), greaterThanOrEqualTo(4.5));
      expect(contrast(s.surface, s.onSurface), greaterThanOrEqualTo(4.5));
      expect(contrast(s.error, s.onError), greaterThanOrEqualTo(4.5));
      expect(
        contrast(theme.scaffoldBackgroundColor, s.onSurface),
        greaterThanOrEqualTo(4.5),
      );
    }
  });
}
