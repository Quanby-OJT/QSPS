import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/flex_theme_config.dart';
import 'package:mobile/features/profile/data/account_failure.dart';
import 'package:mobile/features/profile/data/account_repository.dart';
import 'package:mobile/features/profile/data/sms_settings.dart';
import 'package:mobile/features/profile/presentation/screens/mobile_number_screen.dart';
import 'package:mobile/features/profile/presentation/utils/mobile_number.dart';
import 'package:mobile/shared/widgets/app_states.dart';

import 'account_fakes.dart';

void main() {
  late FakeAccountRepository repo;

  setUp(
    () => repo = FakeAccountRepository(
      fakeSettings(mobile: '09171234567', verified: false),
    ),
  );

  Future<void> pumpScreen(
    WidgetTester tester, {
    ThemeData? theme,
    Size size = const Size(400, 900),
  }) => pumpRouted(
    tester,
    const MobileNumberScreen(),
    overrides: [accountRepositoryProvider.overrideWithValue(repo)],
    theme: theme,
    size: size,
  );

  Future<void> settle(WidgetTester tester) async {
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 500));
  }

  Finder field(String label) => find.widgetWithText(TextFormField, label);

  Future<void> tapText(WidgetTester tester, String label) async {
    final target = find.text(label);
    await tester.ensureVisible(target);
    await tester.tap(target);
    await settle(tester);
  }

  Future<void> sendCode(WidgetTester tester, {String? number}) async {
    if (number != null) await tester.enterText(field('Mobile number'), number);
    await tapText(tester, 'Text me a code');
  }

  Future<void> enterCode(WidgetTester tester, String code) async {
    await tester.enterText(field('Verification code'), code);
    await tapText(tester, 'Verify number');
  }

  testWidgets('verifies a number with a texted code', (tester) async {
    await pumpScreen(tester);
    expect(find.text('Not verified'), findsOneWidget);
    // The saved profile number starts in the field, in readable form.
    expect(find.text('+63 917 123 4567'), findsWidgets);

    await sendCode(tester, number: '0918 765 4321');
    expect(repo.calls.last, 'request:+639187654321');
    expect(find.text('Code sent'), findsOneWidget);
    expect(find.text('Send a new code in 30s'), findsOneWidget);

    await enterCode(tester, '123456');
    expect(repo.calls.last, 'verify:123456');
    expect(find.text('Verified'), findsOneWidget);
    expect(find.text('Your mobile number is verified.'), findsOneWidget);
    expect(field('Verification code'), findsNothing);
  });

  testWidgets('the resend button waits, then works again', (tester) async {
    await pumpScreen(tester);
    await sendCode(tester);

    await tester.pump(const Duration(seconds: 10));
    expect(find.text('Send a new code in 20s'), findsOneWidget);
    await tester.pump(const Duration(seconds: 21));
    expect(find.text('Send a new code'), findsOneWidget);
  });

  testWidgets('an invalid number is caught before any request', (tester) async {
    await pumpScreen(tester);
    await sendCode(tester, number: '12345');

    expect(repo.calls.where((c) => c.startsWith('request')), isEmpty);
    expect(
      find.text('Enter a number like 0917 123 4567 or +63 917 123 4567'),
      findsWidgets,
    );
  });

  testWidgets('a wrong code is shown clearly', (tester) async {
    repo.verifyCodeError = const AccountFailure(
      AccountErrorText.smsWrongCode,
      status: 400,
    );
    await pumpScreen(tester);
    await sendCode(tester);
    await enterCode(tester, '000000');

    expect(find.text(AccountErrorText.smsWrongCode), findsOneWidget);
    expect(find.text('Not verified'), findsOneWidget);
  });

  testWidgets('too many wrong codes ask for a new code', (tester) async {
    repo.verifyCodeError = const AccountFailure(
      AccountErrorText.smsWrongCode,
      status: 400,
    );
    await pumpScreen(tester);
    await sendCode(tester);
    for (var i = 0; i < smsVerifyAttempts; i++) {
      await enterCode(tester, '000000');
    }

    expect(find.text(AccountErrorText.smsTooManyWrongCodes), findsOneWidget);
    expect(field('Verification code'), findsNothing);
    expect(find.text('Text me a code'), findsOneWidget);
  });

  testWidgets('too many SMS requests are explained', (tester) async {
    repo.requestCodeError = const AccountFailure(
      AccountErrorText.smsTooManyCodes,
      status: 429,
    );
    await pumpScreen(tester);
    await sendCode(tester);

    expect(find.text(AccountErrorText.smsTooManyCodes), findsOneWidget);
    expect(field('Verification code'), findsNothing);
  });

  testWidgets('SMS notifications need a verified number', (tester) async {
    await pumpScreen(tester);

    final toggle = tester.widget<Switch>(find.byType(Switch));
    expect(toggle.onChanged, isNull);
    expect(
      find.text('Verify your mobile number to turn these on.'),
      findsOneWidget,
    );
  });

  testWidgets('SMS notifications can be turned on and off', (tester) async {
    repo.settings = fakeSettings();
    await pumpScreen(tester);

    await tester.tap(find.byType(Switch));
    await settle(tester);
    expect(repo.calls.last, 'prefs:true:email:-');
    expect(find.text('SMS notifications are on.'), findsOneWidget);
    expect(tester.widget<Switch>(find.byType(Switch)).value, isTrue);

    await tester.tap(find.byType(Switch));
    await settle(tester);
    expect(repo.calls.last, 'prefs:false:email:-');
    expect(tester.widget<Switch>(find.byType(Switch)).value, isFalse);
  });

  testWidgets('an already verified number is not texted again', (tester) async {
    repo.settings = fakeSettings();
    await pumpScreen(tester);
    await sendCode(tester);

    expect(repo.calls.where((c) => c.startsWith('request')), isEmpty);
    expect(find.text('This number is already verified.'), findsOneWidget);
  });

  testWidgets('the number is locked while sign-in codes use SMS', (
    tester,
  ) async {
    repo.settings = fakeSettings(
      channel: SignInCodeChannel.sms,
      twoFactor: true,
    );
    await pumpScreen(tester);

    expect(field('Mobile number'), findsNothing);
    expect(
      find.textContaining('Sign-in codes go to this number'),
      findsOneWidget,
    );
  });

  testWidgets('a failed load shows an error with Retry', (tester) async {
    repo.loadError = offline();
    await pumpScreen(tester);
    expect(find.byType(ErrorState), findsOneWidget);

    repo.loadError = null;
    await tester.tap(find.text('Try again'));
    await settle(tester);
    expect(find.text('Not verified'), findsOneWidget);
  });

  testWidgets('renders in dark theme on a small phone', (tester) async {
    await pumpScreen(
      tester,
      theme: FlexThemeConfig.dark(),
      size: const Size(360, 640),
    );
    expect(tester.takeException(), isNull);
  });

  group('MobileNumber', () {
    test('accepts the same numbers as the server', () {
      expect(MobileNumber.normalize('0917 123 4567'), '+639171234567');
      expect(MobileNumber.normalize('639171234567'), '+639171234567');
      expect(MobileNumber.normalize('+63 (917) 123-4567'), '+639171234567');
      expect(MobileNumber.normalize('+14155550123'), '+14155550123');
      expect(MobileNumber.normalize('9171234567'), isNull);
      expect(MobileNumber.normalize('12345'), isNull);
      expect(MobileNumber.normalize(''), isNull);
    });

    test('shows Philippine numbers in groups', () {
      expect(MobileNumber.display('+639171234567'), '+63 917 123 4567');
      expect(MobileNumber.display('+14155550123'), '+14155550123');
    });

    test('six-digit codes', () {
      expect(validateSixDigitCode('123 456'), isNull);
      expect(validateSixDigitCode('12345'), 'Enter the 6-digit code');
      expect(validateSixDigitCode(''), 'Enter the code');
    });
  });
}
