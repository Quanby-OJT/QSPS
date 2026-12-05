import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/flex_theme_config.dart';
import 'package:mobile/features/profile/data/account_failure.dart';
import 'package:mobile/features/profile/data/account_repository.dart';
import 'package:mobile/features/profile/presentation/screens/security/change_password_screen.dart';

import 'account_fakes.dart';

void main() {
  late FakeAccountRepository repo;

  setUp(() => repo = FakeAccountRepository(fakeSettings()));

  Future<void> pumpScreen(
    WidgetTester tester, {
    List<Object?>? results,
    ThemeData? theme,
    Size size = const Size(400, 800),
  }) => pumpRouted(
    tester,
    const ChangePasswordScreen(),
    overrides: [accountRepositoryProvider.overrideWithValue(repo)],
    results: results,
    theme: theme,
    size: size,
  );

  Finder field(String label) => find.widgetWithText(TextFormField, label);

  Future<void> fill(
    WidgetTester tester, {
    String current = 'OldPass#2026',
    String next = 'NewPass#2026',
    String? confirm,
  }) async {
    await tester.enterText(field('Current password'), current);
    await tester.enterText(field('New password'), next);
    await tester.enterText(field('Confirm new password'), confirm ?? next);
  }

  Future<void> submit(WidgetTester tester) async {
    final button = find.widgetWithText(FilledButton, 'Change password');
    await tester.ensureVisible(button);
    await tester.tap(button);
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 500));
  }

  group('ChangePasswordValidation', () {
    test('matches the server rules', () {
      expect(ChangePasswordValidation.current(''), isNotNull);
      expect(
        ChangePasswordValidation.newPassword('short', current: 'x'),
        'Password must be at least 8 characters',
      );
      expect(
        ChangePasswordValidation.newPassword('a' * 129, current: 'x'),
        'Password must be at most 128 characters',
      );
      expect(
        ChangePasswordValidation.newPassword(
          'SamePass#1',
          current: 'SamePass#1',
        ),
        'Choose a password different from your current one',
      );
      expect(
        ChangePasswordValidation.newPassword('GoodPass#1', current: 'x'),
        isNull,
      );
      expect(
        ChangePasswordValidation.confirm('abc', newPassword: 'abd'),
        'Passwords do not match',
      );
    });
  });

  testWidgets('changes the password and goes back', (tester) async {
    final results = <Object?>[];
    await pumpScreen(tester, results: results);
    await fill(tester);
    await submit(tester);

    expect(repo.calls, ['password:OldPass#2026>NewPass#2026']);
    expect(
      find.text('Password changed. Other devices were signed out.'),
      findsOneWidget,
    );
    expect(results, [true]);
  });

  testWidgets('mismatched or reused passwords are caught first', (
    tester,
  ) async {
    await pumpScreen(tester);
    await fill(tester, confirm: 'Different#1');
    await submit(tester);
    expect(find.text('Passwords do not match'), findsWidgets);

    await fill(tester, current: 'Same#20261', next: 'Same#20261');
    await submit(tester);
    expect(
      find.text('Choose a password different from your current one'),
      findsWidgets,
    );
    expect(repo.calls, isEmpty);
  });

  testWidgets('a wrong current password is explained and cleared', (
    tester,
  ) async {
    repo.changePasswordError = const AccountFailure(
      AccountErrorText.wrongCurrentPassword,
      status: 400,
    );
    final results = <Object?>[];
    await pumpScreen(tester, results: results);
    await fill(tester);
    await submit(tester);

    expect(find.text(AccountErrorText.wrongCurrentPassword), findsOneWidget);
    final current = tester.widget<TextFormField>(field('Current password'));
    expect(current.controller!.text, isEmpty);
    expect(results, isEmpty);
  });

  testWidgets('renders in dark theme on a small phone', (tester) async {
    await pumpScreen(
      tester,
      theme: FlexThemeConfig.dark(),
      size: const Size(360, 640),
    );
    expect(tester.takeException(), isNull);
  });
}
