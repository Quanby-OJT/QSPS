import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/flex_theme_config.dart';
import 'package:mobile/features/auth/data/models/session_model.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/auth/presentation/screens/forgot_password_screen.dart';
import 'package:mobile/features/auth/presentation/screens/login_screen.dart';
import 'package:mobile/features/auth/presentation/screens/register_screen.dart';
import 'package:mobile/shared/widgets/app_card.dart';

import 'home_harness.dart';

class _SignedOut extends AuthState {
  @override
  Future<SessionModel?> build() async => null;
}

const _smallPhone = Size(360, 640);
const _tablet = Size(800, 1280);
const _tabletLandscape = Size(1280, 800);

final _guidelines = <String, AccessibilityGuideline>{
  'Android tap targets': androidTapTargetGuideline,
  'iOS tap targets': iOSTapTargetGuideline,
  'labelled tap targets': labeledTapTargetGuideline,
  'text contrast': textContrastGuideline,
};

Future<void> _pumpAuthScreen(
  WidgetTester tester,
  Widget screen, {
  Size size = _smallPhone,
  double textScale = 1,
  ThemeData? theme,
}) async {
  tester.view.physicalSize = size * 2;
  tester.view.devicePixelRatio = 2;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(
    ProviderScope(
      overrides: [authStateProvider.overrideWith(_SignedOut.new)],
      child: MaterialApp(
        theme: theme ?? FlexThemeConfig.light(),
        builder: (context, child) => MediaQuery(
          data: MediaQuery.of(
            context,
          ).copyWith(textScaler: TextScaler.linear(textScale)),
          child: child!,
        ),
        home: screen,
      ),
    ),
  );
  await tester.pumpAndSettle();
}

Future<void> _openAccount(WidgetTester tester) async {
  await tester.tap(find.text('Account'));
  await tester.pumpAndSettle();
}

/// Phase-1 screens (Home shell, Account, sign-in forms) on a small phone, a
/// tablet, with very large text, and against the accessibility guidelines.
void main() {
  final inThreeDays = DateTime.now().toUtc().add(const Duration(days: 3));

  group('no overflow', () {
    for (final size in [_smallPhone, _tablet, _tabletLandscape]) {
      final name = '${size.width.toInt()}x${size.height.toInt()}';

      testWidgets('Home at $name', (tester) async {
        await pumpHome(
          tester,
          size: size,
          bookings: [paidBooking(startsAt: inThreeDays)],
        );
        expect(tester.takeException(), isNull);
      });

      testWidgets('Account at $name', (tester) async {
        await pumpHome(tester, size: size);
        await _openAccount(tester);
        expect(tester.takeException(), isNull);
      });
    }

    for (final (name, screen) in [
      ('login', const LoginScreen()),
      ('register', const RegisterScreen()),
      ('forgot password', const ForgotPasswordScreen()),
    ]) {
      testWidgets('$name at 200% text on a small phone', (tester) async {
        await _pumpAuthScreen(tester, screen, textScale: 2);
        expect(
          MediaQuery.textScalerOf(
            tester.element(find.byType(Scaffold).first),
          ).scale(10),
          20,
        );
        expect(tester.takeException(), isNull);
      });
    }

    testWidgets('Home at 200% text on a small phone', (tester) async {
      await pumpHome(
        tester,
        textScale: 2,
        bookings: [paidBooking(startsAt: inThreeDays)],
      );
      final scale = MediaQuery.textScalerOf(
        tester.element(find.byType(Scaffold).first),
      );
      expect(scale.scale(10), 20);
      expect(tester.takeException(), isNull);
    });

    testWidgets('Account at 200% text on a small phone', (tester) async {
      await pumpHome(tester, textScale: 2);
      await _openAccount(tester);
      expect(tester.takeException(), isNull);
    });
  });

  testWidgets('on a tablet, Home cards stop at the content width', (
    tester,
  ) async {
    await pumpHome(
      tester,
      size: _tabletLandscape,
      bookings: [paidBooking(startsAt: inThreeDays)],
    );
    for (final card in find.byType(AppCard).evaluate()) {
      expect(
        (card.renderObject! as RenderBox).size.width,
        lessThanOrEqualTo(560),
      );
    }
  });

  testWidgets('on a tablet, Account groups stop at the content width', (
    tester,
  ) async {
    await pumpHome(tester, size: _tabletLandscape);
    await _openAccount(tester);
    for (final card in find.byType(AppCard).evaluate()) {
      expect(
        (card.renderObject! as RenderBox).size.width,
        lessThanOrEqualTo(560),
      );
    }
  });

  group('accessibility guidelines', () {
    for (final MapEntry(key: rule, value: guideline) in _guidelines.entries) {
      for (final (themeName, theme) in [
        ('light', FlexThemeConfig.light()),
        ('dark', FlexThemeConfig.dark()),
      ]) {
        testWidgets('Home meets $rule ($themeName)', (tester) async {
          final handle = tester.ensureSemantics();
          await pumpHome(
            tester,
            theme: theme,
            bookings: [paidBooking(startsAt: inThreeDays)],
          );
          await expectLater(tester, meetsGuideline(guideline));
          handle.dispose();
        });

        testWidgets('Account meets $rule ($themeName)', (tester) async {
          final handle = tester.ensureSemantics();
          await pumpHome(tester, theme: theme);
          await _openAccount(tester);
          await expectLater(tester, meetsGuideline(guideline));
          handle.dispose();
        });

        for (final (name, screen) in [
          ('Login', const LoginScreen()),
          ('Register', const RegisterScreen()),
          ('Forgot password', const ForgotPasswordScreen()),
        ]) {
          testWidgets('$name meets $rule ($themeName)', (tester) async {
            final handle = tester.ensureSemantics();
            await _pumpAuthScreen(tester, screen, theme: theme);
            await expectLater(tester, meetsGuideline(guideline));
            handle.dispose();
          });
        }
      }
    }
  });
}
