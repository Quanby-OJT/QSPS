import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/flex_theme_config.dart';
import 'package:mobile/features/auth/data/two_factor_repository.dart';
import 'package:mobile/features/profile/data/account_failure.dart';
import 'package:mobile/features/profile/presentation/screens/security/authenticator_setup_screen.dart';
import 'package:mobile/shared/widgets/app_button.dart';

import 'account_fakes.dart';

/// Turning on two-step verification: password, key, first code, recovery
/// codes.
void main() {
  late FakeTwoFactorRepository repo;

  setUp(() => repo = FakeTwoFactorRepository());

  /// Scrolls the lazy list until [label] is built and visible, then taps it.
  Future<void> tapText(WidgetTester tester, String label) async {
    final target = find.text(label);
    await tester.scrollUntilVisible(
      target,
      200,
      scrollable: find.byType(Scrollable).first,
    );
    await tester.tap(target);
  }

  Future<void> enterPassword(WidgetTester tester, String password) async {
    await tester.enterText(
      find.widgetWithText(TextFormField, 'Password'),
      password,
    );
    await tester.tap(find.widgetWithText(AppButton, 'Continue'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 500));
  }

  Future<void> start(
    WidgetTester tester, {
    List<Object?>? results,
    AuthenticatorLauncher? launcher,
  }) async {
    await pumpRouted(
      tester,
      AuthenticatorSetupScreen(launcher: launcher),
      overrides: [twoFactorRepositoryProvider.overrideWithValue(repo)],
      results: results,
    );
    await tester.tap(find.text('Get started'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 500));
    expect(find.text('Confirm your password'), findsOneWidget);
  }

  testWidgets('full setup: key, code, recovery codes, done', (tester) async {
    final results = <Object?>[];
    await start(tester, results: results);
    await enterPassword(tester, 'Secret#123');

    expect(repo.calls, ['start:Secret#123']);
    expect(find.text('Add QSPS to your authenticator app'), findsOneWidget);
    expect(find.text(setupKey), findsOneWidget);
    expect(find.text('Open authenticator app'), findsOneWidget);

    // A short code is caught before any request.
    await tester.enterText(
      find.widgetWithText(TextFormField, 'Code from the app'),
      '123',
    );
    await tapText(tester, 'Verify and turn on');
    await tester.pump();
    expect(repo.calls.where((c) => c.startsWith('confirm')), isEmpty);

    await tester.enterText(
      find.widgetWithText(TextFormField, 'Code from the app'),
      '654321',
    );
    await tapText(tester, 'Verify and turn on');
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 500));

    expect(repo.calls.last, 'confirm:654321');
    expect(find.text('Save your recovery codes'), findsOneWidget);
    for (final code in recoveryCodes) {
      expect(find.text(code), findsOneWidget);
    }

    // Done stays off until the user says the codes are saved.
    final done = find.widgetWithText(AppButton, 'Done');
    await tester.scrollUntilVisible(
      done,
      200,
      scrollable: find.byType(Scrollable).first,
    );
    expect(tester.widget<AppButton>(done).onPressed, isNull);

    await tapText(tester, 'I saved my recovery codes');
    await tester.pump();
    expect(tester.widget<AppButton>(done).onPressed, isNotNull);

    await tester.tap(done);
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 500));
    expect(results, [true]);
  });

  testWidgets('a wrong first code keeps the user on the key step', (
    tester,
  ) async {
    repo.confirmError = refused(401, {'code': 'INVALID_CODE'});
    await start(tester);
    await enterPassword(tester, 'Secret#123');

    await tester.enterText(
      find.widgetWithText(TextFormField, 'Code from the app'),
      '111111',
    );
    await tapText(tester, 'Verify and turn on');
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 500));

    expect(find.text(AccountErrorText.twoFactorWrongCode), findsOneWidget);
    expect(find.text('Verify and turn on'), findsOneWidget);
    expect(find.text('Save your recovery codes'), findsNothing);
  });

  testWidgets('a wrong password is explained and nothing starts', (
    tester,
  ) async {
    repo.startError = refused(400, {'code': 'INVALID_PASSWORD'});
    await start(tester);
    await enterPassword(tester, 'wrong');

    expect(find.text(AccountErrorText.wrongPassword), findsOneWidget);
    expect(find.text('Get started'), findsOneWidget);
  });

  testWidgets('cancelling the password asks nothing of the server', (
    tester,
  ) async {
    await start(tester);
    await tester.tap(find.text('Cancel'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 500));

    expect(repo.calls, isEmpty);
    expect(find.text('Get started'), findsOneWidget);
  });

  testWidgets('no authenticator app: the user is told to copy the key', (
    tester,
  ) async {
    Uri? opened;
    await start(
      tester,
      launcher: (uri) async {
        opened = uri;
        return false;
      },
    );
    await enterPassword(tester, 'Secret#123');

    await tester.tap(find.text('Open authenticator app'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 500));

    expect(opened.toString(), totpUri);
    expect(find.textContaining('Copy the setup key'), findsOneWidget);
  });

  testWidgets('leaving at the codes step asks first', (tester) async {
    final results = <Object?>[];
    await start(tester, results: results);
    await enterPassword(tester, 'Secret#123');
    await tester.enterText(
      find.widgetWithText(TextFormField, 'Code from the app'),
      '654321',
    );
    await tapText(tester, 'Verify and turn on');
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 500));

    final navigator = tester.state<NavigatorState>(find.byType(Navigator).last);
    await navigator.maybePop();
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 500));
    expect(find.text('Leave without saving?'), findsOneWidget);

    await tester.tap(find.text('Stay'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 500));
    expect(find.text('Save your recovery codes'), findsOneWidget);
    expect(results, isEmpty);
  });

  testWidgets('renders in dark theme on a small phone', (tester) async {
    await pumpRouted(
      tester,
      const AuthenticatorSetupScreen(),
      overrides: [twoFactorRepositoryProvider.overrideWithValue(repo)],
      theme: FlexThemeConfig.dark(),
      size: const Size(360, 640),
    );
    await tester.tap(find.text('Get started'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 500));
    await enterPassword(tester, 'Secret#123');

    expect(tester.takeException(), isNull);
    expect(find.text(setupKey), findsOneWidget);
  });

  test('the setup key is read from the authenticator link', () {
    const enrolment = AuthenticatorEnrolment(
      totpUri: totpUri,
      recoveryCodes: recoveryCodes,
    );
    expect(enrolment.setupKey, setupKey);
    expect(
      const AuthenticatorEnrolment(
        totpUri: 'nonsense',
        recoveryCodes: [],
      ).setupKey,
      '',
    );
  });
}
