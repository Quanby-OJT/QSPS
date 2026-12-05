import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/flex_theme_config.dart';
import 'package:mobile/features/auth/data/models/session_model.dart';
import 'package:mobile/features/auth/data/two_factor_repository.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/auth/presentation/screens/two_factor_screen.dart';

import '../profile/account_fakes.dart';

class _SignedOut extends AuthState {
  @override
  Future<SessionModel?> build() async => null;
}

/// The sign-in challenge offers a one-time code, which the server sends by
/// email or by SMS, whichever the account chose.
void main() {
  late FakeTwoFactorRepository repo;

  setUp(() => repo = FakeTwoFactorRepository());

  Future<void> pumpChallenge(WidgetTester tester) async {
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          authStateProvider.overrideWith(_SignedOut.new),
          twoFactorRepositoryProvider.overrideWithValue(repo),
        ],
        child: MaterialApp(
          theme: FlexThemeConfig.light(),
          home: const TwoFactorScreen(),
        ),
      ),
    );
    await tester.pump();
  }

  Future<void> sendCode(WidgetTester tester) async {
    final button = find.text('Send me a one-time code');
    await tester.ensureVisible(button);
    await tester.tap(button);
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 500));
  }

  testWidgets('a sent code switches to the one-time code field', (
    tester,
  ) async {
    await pumpChallenge(tester);
    await sendCode(tester);

    expect(repo.calls, ['send']);
    expect(find.text('One-time code'), findsOneWidget);
    expect(find.textContaining('by text message'), findsOneWidget);
    expect(find.text('Send a new code'), findsOneWidget);
  });

  testWidgets('an SMS that cannot go out points to the other ways in', (
    tester,
  ) async {
    repo.sendError = refused(500, {'message': 'SMS sign-in codes are down'});
    await pumpChallenge(tester);
    await sendCode(tester);

    expect(
      find.text(
        'We could not send a code right now. Use your authenticator app or '
        'a recovery code.',
      ),
      findsOneWidget,
    );
    expect(find.text('Authentication code'), findsOneWidget);
  });

  testWidgets('too many SMS requests are explained', (tester) async {
    repo.sendError = refused(429);
    await pumpChallenge(tester);
    await sendCode(tester);

    expect(find.textContaining('Too many code requests'), findsOneWidget);
  });

  testWidgets('an unverified number is explained', (tester) async {
    repo.sendError = refused(400, {
      'message': 'A verified mobile number is required for SMS codes.',
    });
    await pumpChallenge(tester);
    await sendCode(tester);

    expect(
      find.textContaining('mobile number is not verified'),
      findsOneWidget,
    );
  });
}
