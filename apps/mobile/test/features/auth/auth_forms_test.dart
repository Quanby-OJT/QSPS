import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/navigation/app_router.dart';
import 'package:mobile/core/theme/flex_theme_config.dart';
import 'package:mobile/features/auth/data/models/session_model.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/auth/presentation/screens/forgot_password_screen.dart';
import 'package:mobile/features/auth/presentation/screens/login_screen.dart';
import 'package:mobile/features/auth/presentation/screens/register_screen.dart';
import 'package:mobile/shared/widgets/app_button.dart';
import 'package:mobile/shared/widgets/app_text_field.dart';

/// Counts sign-in and sign-up requests. Each one stays open until [release]
/// so a second tap lands while the first is still running.
class _CountingAuth extends AuthState {
  static int signIns = 0;
  static int signUps = 0;
  static Completer<void> gate = Completer<void>();

  static void reset() {
    signIns = 0;
    signUps = 0;
    gate = Completer<void>();
  }

  @override
  Future<SessionModel?> build() async => null;

  @override
  Future<void> signIn({
    required String email,
    required String password,
    String? captchaToken,
  }) async {
    signIns++;
    await gate.future;
  }

  @override
  Future<void> signUp({
    required String email,
    required String password,
    required String name,
    String? captchaToken,
    String? privacyNoticeVersion,
  }) async {
    signUps++;
    await gate.future;
  }
}

Future<void> _pump(WidgetTester tester, Widget screen) async {
  // Inside the test's own zone, so completing the gate runs on its clock.
  _CountingAuth.reset();
  tester.view.physicalSize = const Size(360, 640) * 2;
  tester.view.devicePixelRatio = 2;
  addTearDown(tester.view.reset);

  final router = GoRouter(
    initialLocation: '/screen',
    routes: [
      GoRoute(path: '/screen', builder: (_, _) => screen),
      GoRoute(
        path: AppRoutes.checkEmail,
        builder: (_, _) => const Scaffold(body: Text('CHECK EMAIL')),
      ),
    ],
  );
  addTearDown(router.dispose);

  await tester.pumpWidget(
    ProviderScope(
      overrides: [authStateProvider.overrideWith(_CountingAuth.new)],
      child: MaterialApp.router(
        theme: FlexThemeConfig.light(),
        routerConfig: router,
      ),
    ),
  );
  await tester.pumpAndSettle();
}

/// The visible error line under a field (the field's own error text is
/// hidden and kept only for screen readers).
Finder _error(String text) => find.byWidgetPredicate(
  (widget) =>
      widget is Text &&
      widget.key == const ValueKey('app-text-field-error') &&
      widget.data == text,
);

Finder _field(String label) => find.widgetWithText(AppTextField, label);

EditableText _editable(WidgetTester tester, String label) =>
    tester.widget<EditableText>(
      find.descendant(of: _field(label), matching: find.byType(EditableText)),
    );

void main() {
  group('register', () {
    testWidgets('an empty form shows a readable error under every field and '
        'puts the cursor in the first one', (tester) async {
      await _pump(tester, const RegisterScreen());

      await tester.ensureVisible(find.text('Sign Up').last);
      await tester.tap(find.text('Sign Up').last);
      await tester.pumpAndSettle();

      expect(_error('Please enter your name'), findsOneWidget);
      expect(_error('Please enter your email'), findsOneWidget);
      expect(_error('Please enter your password'), findsOneWidget);
      expect(_error('Please type your password again'), findsOneWidget);
      expect(
        find.text('Please accept the Privacy Notice to create an account.'),
        findsOneWidget,
      );

      // Scrolled back up to the first wrong field, with the cursor in it.
      expect(_editable(tester, 'Name').focusNode.hasFocus, isTrue);
      expect(tester.getTopLeft(_field('Name')).dy, greaterThanOrEqualTo(0));
      expect(_CountingAuth.signUps, 0);
    });

    testWidgets('a fixed field loses its error as the user types', (
      tester,
    ) async {
      await _pump(tester, const RegisterScreen());
      await tester.ensureVisible(find.text('Sign Up').last);
      await tester.tap(find.text('Sign Up').last);
      await tester.pumpAndSettle();
      expect(_error('Please enter your name'), findsOneWidget);

      await tester.enterText(_field('Name'), 'Juana');
      await tester.pumpAndSettle();

      expect(_error('Please enter your name'), findsNothing);
    });

    testWidgets('checks the email, the password rule and the repeat', (
      tester,
    ) async {
      await _pump(tester, const RegisterScreen());
      expect(find.text('At least 8 characters.'), findsOneWidget);

      await tester.enterText(_field('Name'), 'Juana');
      await tester.enterText(_field('Email'), 'juana@example');
      await tester.enterText(_field('Password'), 'short');
      await tester.enterText(_field('Confirm Password'), 'different');
      await tester.ensureVisible(find.text('Sign Up').last);
      await tester.tap(find.text('Sign Up').last);
      await tester.pumpAndSettle();

      expect(_error('Enter an email like name@example.com'), findsOneWidget);
      expect(_error('Password must be at least 8 characters'), findsOneWidget);
      expect(_error('Passwords do not match'), findsOneWidget);
      expect(_editable(tester, 'Email').focusNode.hasFocus, isTrue);
    });

    testWidgets('fields carry autofill hints for password managers', (
      tester,
    ) async {
      await _pump(tester, const RegisterScreen());

      expect(_editable(tester, 'Name').autofillHints, [AutofillHints.name]);
      expect(_editable(tester, 'Email').autofillHints, [AutofillHints.email]);
      expect(_editable(tester, 'Password').autofillHints, [
        AutofillHints.newPassword,
      ]);
      expect(find.byType(AutofillGroup), findsOneWidget);
    });

    testWidgets('tapping Sign Up twice sends one request', (tester) async {
      await _pump(tester, const RegisterScreen());

      await tester.enterText(_field('Name'), 'Juana');
      await tester.enterText(_field('Email'), 'juana@example.test');
      await tester.enterText(_field('Password'), 'long enough 1');
      await tester.enterText(_field('Confirm Password'), 'long enough 1');
      await tester.ensureVisible(find.byType(CheckboxListTile));
      await tester.tap(find.byType(CheckboxListTile));
      await tester.pump();

      // The second tap lands while the first request is still open.
      await tester.ensureVisible(find.byType(AppButton));
      await tester.tap(find.byType(AppButton));
      await tester.pump();
      await tester.tap(find.byType(AppButton), warnIfMissed: false);
      await tester.pump();

      expect(_CountingAuth.signUps, 1);
      _CountingAuth.gate.complete();
      await tester.pumpAndSettle();
    });
  });

  group('login', () {
    testWidgets('Sign In and the keyboard Done key together send one '
        'request', (tester) async {
      await _pump(tester, const LoginScreen());

      await tester.enterText(_field('Email'), 'juana@example.test');
      await tester.enterText(_field('Password'), 'long enough 1');
      await tester.testTextInput.receiveAction(TextInputAction.done);
      await tester.pump();
      await tester.ensureVisible(find.byType(AppButton));
      await tester.tap(find.byType(AppButton), warnIfMissed: false);
      await tester.pump();

      expect(_CountingAuth.signIns, 1);
      _CountingAuth.gate.complete();
      await tester.pumpAndSettle();
    });

    testWidgets('the password can be shown and hidden', (tester) async {
      await _pump(tester, const LoginScreen());

      expect(_editable(tester, 'Password').obscureText, isTrue);
      await tester.tap(find.byTooltip('Show password'));
      await tester.pump();
      expect(_editable(tester, 'Password').obscureText, isFalse);
      await tester.tap(find.byTooltip('Hide password'));
      await tester.pump();
      expect(_editable(tester, 'Password').obscureText, isTrue);
    });

    testWidgets('an empty sign-in shows inline errors and sends nothing', (
      tester,
    ) async {
      await _pump(tester, const LoginScreen());

      await tester.ensureVisible(find.text('Sign In'));
      await tester.tap(find.text('Sign In'));
      await tester.pumpAndSettle();

      expect(_error('Please enter your email'), findsOneWidget);
      expect(_error('Please enter your password'), findsOneWidget);
      expect(_CountingAuth.signIns, 0);
    });
  });

  testWidgets('forgot password checks the email before sending', (
    tester,
  ) async {
    await _pump(tester, const ForgotPasswordScreen());

    await tester.enterText(_field('Email'), 'not-an-email');
    await tester.tap(find.text('Send reset link'));
    await tester.pumpAndSettle();

    expect(_error('Enter an email like name@example.com'), findsOneWidget);
  });

  testWidgets('a focused field scrolls with room for the button under it', (
    tester,
  ) async {
    await _pump(tester, const LoginScreen());
    final field = tester.widget<TextField>(
      find.descendant(of: _field('Password'), matching: find.byType(TextField)),
    );
    expect(
      field.scrollPadding.bottom,
      AppTextField.defaultScrollPadding.bottom,
    );
    expect(field.scrollPadding.bottom, greaterThan(100));
  });
}
