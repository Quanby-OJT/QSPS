import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/flex_theme_config.dart';
import 'package:mobile/features/auth/data/two_factor_repository.dart';
import 'package:mobile/features/profile/account_routes.dart';
import 'package:mobile/features/profile/data/account_failure.dart';
import 'package:mobile/features/profile/data/account_repository.dart';
import 'package:mobile/features/profile/data/sms_settings.dart';
import 'package:mobile/features/profile/presentation/screens/security/security_screen.dart';
import 'package:mobile/shared/widgets/app_button.dart';
import 'package:mobile/shared/widgets/app_states.dart';

import 'account_fakes.dart';

void main() {
  late FakeTwoFactorRepository twoFactor;
  late FakeAccountRepository account;

  setUp(() {
    twoFactor = FakeTwoFactorRepository();
    account = FakeAccountRepository(fakeSettings());
  });

  Future<void> pumpSecurity(
    WidgetTester tester, {
    ThemeData? theme,
    Size size = const Size(400, 800),
  }) => pumpRouted(
    tester,
    const SecurityScreen(),
    overrides: [
      twoFactorRepositoryProvider.overrideWithValue(twoFactor),
      accountRepositoryProvider.overrideWithValue(account),
    ],
    theme: theme,
    size: size,
  );

  Future<void> settle(WidgetTester tester) async {
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 500));
  }

  testWidgets('off: offers setup and opens the setup screen', (tester) async {
    await pumpSecurity(tester);

    expect(find.text('Off'), findsOneWidget);
    await tester.tap(find.text('Set up authenticator app'));
    await settle(tester);

    expect(
      find.text('Pushed ${AccountRoutes.authenticatorSetup}'),
      findsOneWidget,
    );
  });

  testWidgets('on: turning off asks for the password, then shows Off', (
    tester,
  ) async {
    account.settings = fakeSettings(twoFactor: true);
    twoFactor.onChanged = () => account.settings = fakeSettings();
    await pumpSecurity(tester);

    expect(find.text('On'), findsOneWidget);
    await tester.tap(find.widgetWithText(AppButton, 'Turn off'));
    await settle(tester);
    expect(find.text('Turn off two-step verification?'), findsOneWidget);

    await tester.enterText(
      find.widgetWithText(TextFormField, 'Password'),
      'Secret#123',
    );
    await tester.tap(find.widgetWithText(AppButton, 'Turn off').last);
    await settle(tester);

    expect(twoFactor.calls, ['disable:Secret#123']);
    expect(find.text('Two-step verification is off.'), findsOneWidget);
    expect(find.text('Off'), findsOneWidget);
  });

  testWidgets('turning off with a wrong password keeps it on', (tester) async {
    account.settings = fakeSettings(twoFactor: true);
    twoFactor.disableError = refused(400, {'code': 'INVALID_PASSWORD'});
    await pumpSecurity(tester);

    await tester.tap(find.widgetWithText(AppButton, 'Turn off'));
    await settle(tester);
    await tester.enterText(
      find.widgetWithText(TextFormField, 'Password'),
      'nope',
    );
    await tester.tap(find.widgetWithText(AppButton, 'Turn off').last);
    await settle(tester);

    expect(find.text(AccountErrorText.wrongPassword), findsOneWidget);
    expect(find.text('On'), findsOneWidget);
  });

  testWidgets('an empty password is caught in the dialog', (tester) async {
    account.settings = fakeSettings(twoFactor: true);
    await pumpSecurity(tester);

    await tester.tap(find.widgetWithText(AppButton, 'Turn off'));
    await settle(tester);
    await tester.tap(find.widgetWithText(AppButton, 'Turn off').last);
    await settle(tester);

    expect(find.text('Enter your password'), findsWidgets);
    expect(twoFactor.calls, isEmpty);
  });

  testWidgets('new recovery codes are shown once', (tester) async {
    account.settings = fakeSettings(twoFactor: true);
    await pumpSecurity(tester);

    await tester.tap(find.text('Get new recovery codes'));
    await settle(tester);
    await tester.enterText(
      find.widgetWithText(TextFormField, 'Password'),
      'Secret#123',
    );
    await tester.tap(find.widgetWithText(AppButton, 'Get new codes'));
    await settle(tester);

    expect(twoFactor.calls, ['regenerate:Secret#123']);
    expect(find.text('Your new recovery codes'), findsOneWidget);
    expect(find.text('new01-codes'), findsOneWidget);
  });

  testWidgets('SMS codes are offered only when available', (tester) async {
    account.settings = fakeSettings(verified: false, twoFactor: true);
    await pumpSecurity(tester);

    final sms = find.widgetWithText(ListTile, 'Text message (SMS)');
    expect(tester.widget<ListTile>(sms).enabled, isFalse);
    expect(find.text('Verify your mobile number first.'), findsOneWidget);

    await tester.tap(find.text('Verify mobile number'));
    await settle(tester);
    expect(find.text('Pushed ${AccountRoutes.mobile}'), findsOneWidget);
  });

  testWidgets('choosing SMS asks for the password and saves', (tester) async {
    account.settings = fakeSettings(twoFactor: true);
    await pumpSecurity(tester);

    final sms = find.widgetWithText(ListTile, 'Text message (SMS)');
    expect(tester.widget<ListTile>(sms).enabled, isTrue);
    await tester.tap(sms);
    await settle(tester);
    await tester.enterText(
      find.widgetWithText(TextFormField, 'Password'),
      'Secret#123',
    );
    await tester.tap(find.widgetWithText(AppButton, 'Save'));
    await settle(tester);

    expect(account.calls.last, 'prefs:false:sms:Secret#123');
    expect(account.settings.signInCodeChannel, SignInCodeChannel.sms);
    expect(
      find.text('Sign-in codes will come by text message.'),
      findsOneWidget,
    );
  });

  testWidgets('a failed load shows an error with Retry', (tester) async {
    account.loadError = offline();
    await pumpSecurity(tester);

    expect(find.byType(ErrorState), findsOneWidget);
    account.loadError = null;
    await tester.tap(find.text('Try again'));
    await settle(tester);
    expect(find.text('Off'), findsOneWidget);
  });

  testWidgets('renders in dark theme on a small phone', (tester) async {
    account.settings = fakeSettings(twoFactor: true);
    await pumpSecurity(
      tester,
      theme: FlexThemeConfig.dark(),
      size: const Size(360, 640),
    );
    expect(tester.takeException(), isNull);
    expect(find.text('On'), findsOneWidget);
  });
}
