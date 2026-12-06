import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/network/network_status.dart';
import 'package:mobile/core/theme/flex_theme_config.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/profile/data/account_failure.dart';
import 'package:mobile/features/profile/data/profile_repository.dart';
import 'package:mobile/features/profile/presentation/screens/edit_profile_screen.dart';
import 'package:mobile/shared/widgets/app_button.dart';
import 'package:mobile/shared/widgets/app_states.dart';

import 'account_fakes.dart';

void main() {
  late FakeProfileRepository repo;

  setUp(() => repo = FakeProfileRepository(fakeProfile()));

  Future<void> pumpEdit(
    WidgetTester tester, {
    List<Object?>? results,
    ThemeData? theme,
    Size size = const Size(400, 900),
  }) => pumpRouted(
    tester,
    const EditProfileScreen(),
    overrides: [
      authStateProvider.overrideWith(SignedOutAuth.new),
      profileRepositoryProvider.overrideWithValue(repo),
    ],
    results: results,
    theme: theme,
    size: size,
  );

  Future<void> settle(WidgetTester tester) async {
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 500));
  }

  Finder field(String label) => find.widgetWithText(TextFormField, label);

  Future<void> tapSave(WidgetTester tester) async {
    final save = find.text('Save changes');
    await tester.ensureVisible(save);
    await tester.tap(save);
    await settle(tester);
  }

  testWidgets('starts from the saved profile; email is read-only', (
    tester,
  ) async {
    await pumpEdit(tester);

    expect(find.text('juan@example.test'), findsOneWidget);
    expect(find.text('Juan Dela Cruz'), findsOneWidget);
    expect(find.text('09171234567'), findsOneWidget);
    expect(find.text('1990-05-20'), findsOneWidget);
    expect(find.text('Filipino'), findsOneWidget);
    expect(field('Email'), findsNothing);
  });

  testWidgets('saves the changed fields, trimmed, and goes back', (
    tester,
  ) async {
    final results = <Object?>[];
    await pumpEdit(tester, results: results);

    await tester.enterText(field('Full name'), '  Juana Dela Cruz ');
    await tester.enterText(field('Mobile number'), '0918 765 4321');
    await tapSave(tester);

    expect(repo.saved.single, {
      'name': 'Juana Dela Cruz',
      'mobile': '09187654321',
      'birthDate': '1990-05-20',
      'nationality': 'Filipino',
      'gender': 'Male',
    });
    expect(
      find.text('Profile saved. Verify your new mobile number to get SMS.'),
      findsOneWidget,
    );
    expect(results, [true]);
  });

  testWidgets('invalid values are caught before any request', (tester) async {
    await pumpEdit(tester);

    await tester.enterText(field('Full name'), '   ');
    await tester.enterText(field('Mobile number'), '12345');
    await tester.enterText(field('Birth date'), '2990-01-01');
    await tapSave(tester);

    expect(repo.saved, isEmpty);
    expect(find.text('Name is required'), findsWidgets);
    expect(find.text('Enter a valid mobile number'), findsWidgets);
    expect(find.text('Enter a valid birth date (YYYY-MM-DD)'), findsWidgets);
  });

  testWidgets('an unchanged profile is not sent again', (tester) async {
    await pumpEdit(tester);
    await tapSave(tester);

    expect(repo.saved, isEmpty);
    expect(find.textContaining('Nothing to save'), findsOneWidget);
  });

  testWidgets('a refused mobile change is explained', (tester) async {
    repo.saveError = refused(409, {
      'message': 'Switch sign-in codes to email in Account settings first.',
    });
    final results = <Object?>[];
    await pumpEdit(tester, results: results);

    await tester.enterText(field('Mobile number'), '09187654321');
    await tapSave(tester);

    expect(find.text(AccountErrorText.profileMobileLocked), findsOneWidget);
    expect(results, isEmpty);
  });

  testWidgets('a server refusal never shows the server text', (tester) async {
    repo.saveError = refused(400, {'message': 'mobile: Invalid at path x'});
    await pumpEdit(tester);

    await tester.enterText(field('Full name'), 'Juana');
    await tapSave(tester);

    expect(find.text('Please check the details you entered.'), findsOneWidget);
    expect(find.textContaining('Invalid at path'), findsNothing);
  });

  testWidgets('leaving with unsaved changes asks first', (tester) async {
    await pumpEdit(tester);
    await tester.enterText(field('Full name'), 'Juana');
    await settle(tester);

    final navigator = tester.state<NavigatorState>(find.byType(Navigator).last);
    await navigator.maybePop();
    await settle(tester);
    expect(find.text('Discard changes?'), findsOneWidget);

    await tester.tap(find.text('Discard'));
    await settle(tester);
    expect(find.text('Launcher'), findsOneWidget);
  });

  testWidgets('a failed load shows an error with Retry', (tester) async {
    repo.loadError = offline();
    await pumpEdit(tester);

    expect(find.byType(ErrorState), findsOneWidget);
    repo.loadError = null;
    await tester.tap(find.text('Try again'));
    await settle(tester);
    expect(find.text('Juan Dela Cruz'), findsOneWidget);
  });

  for (final size in const [Size(360, 640), Size(800, 1280)]) {
    testWidgets('renders in dark theme at ${size.width.toInt()} dp', (
      tester,
    ) async {
      await pumpEdit(tester, theme: FlexThemeConfig.dark(), size: size);
      expect(tester.takeException(), isNull);

      // On a tablet the form stops growing at the content width.
      final save = find.widgetWithText(FilledButton, 'Save changes');
      await tester.ensureVisible(save);
      expect(tester.getSize(save).width, lessThanOrEqualTo(560));
    });
  }

  testWidgets('offline, Save changes is disabled and says why', (tester) async {
    await pumpRouted(
      tester,
      const EditProfileScreen(),
      overrides: [
        authStateProvider.overrideWith(SignedOutAuth.new),
        profileRepositoryProvider.overrideWithValue(repo),
        isOfflineProvider.overrideWithValue(true),
      ],
    );

    await tester.enterText(field('Full name'), 'Juana Dela Cruz');
    await tester.pump();
    final save = find.ancestor(
      of: find.text('Save changes'),
      matching: find.byType(AppButton),
    );
    await tester.ensureVisible(save);
    expect(tester.widget<AppButton>(save).onPressed, isNull);
    expect(
      find.textContaining("You're offline. This needs a connection"),
      findsOneWidget,
    );
  });
}
