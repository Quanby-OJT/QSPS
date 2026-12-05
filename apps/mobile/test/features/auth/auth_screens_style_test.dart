import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/flex_theme_config.dart';
import 'package:mobile/features/auth/data/models/session_model.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/auth/presentation/screens/check_email_screen.dart';
import 'package:mobile/features/auth/presentation/screens/forgot_password_screen.dart';
import 'package:mobile/features/auth/presentation/screens/login_screen.dart';
import 'package:mobile/features/auth/presentation/screens/register_screen.dart';
import 'package:mobile/features/auth/presentation/widgets/auth_layout.dart';
import 'package:mobile/shared/widgets/app_button.dart';
import 'package:mobile/shared/widgets/app_text_field.dart';

class _SignedOut extends AuthState {
  @override
  Future<SessionModel?> build() async => null;
}

/// Restyle part: the auth screens are built from the design
/// system and lay out on a small phone and a tablet, light and dark.
void main() {
  final screens = <String, Widget>{
    'login': const LoginScreen(),
    'register': const RegisterScreen(),
    'forgot password': const ForgotPasswordScreen(),
    'check email': const CheckEmailScreen(email: 'juan@example.test'),
  };

  for (final MapEntry(key: name, value: screen) in screens.entries) {
    for (final (themeName, theme) in [
      ('light', FlexThemeConfig.light()),
      ('dark', FlexThemeConfig.dark()),
    ]) {
      for (final size in const [Size(360, 640), Size(800, 1280)]) {
        testWidgets('$name renders in $themeName at ${size.width.toInt()} dp', (
          tester,
        ) async {
          tester.view.physicalSize = size * 2;
          tester.view.devicePixelRatio = 2;
          addTearDown(tester.view.reset);

          await tester.pumpWidget(
            ProviderScope(
              overrides: [authStateProvider.overrideWith(_SignedOut.new)],
              child: MaterialApp(theme: theme, home: screen),
            ),
          );
          await tester.pump();

          expect(tester.takeException(), isNull);
          expect(find.byType(AppButton), findsWidgets);
          if (name != 'check email') {
            expect(find.byType(AppTextField), findsWidgets);
          }

          // On a tablet the form stops growing at the content width.
          final button = tester.getSize(find.byType(AppButton).first);
          expect(button.width, lessThanOrEqualTo(560));
        });
      }
    }
  }

  test('auth title and subtitle come from the theme', () {
    final theme = FlexThemeConfig.dark();
    expect(AuthStyles.title(theme)?.color, theme.colorScheme.onSurface);
    expect(
      AuthStyles.subtitle(theme)?.color,
      theme.colorScheme.onSurfaceVariant,
    );
  });
}
