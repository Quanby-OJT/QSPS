import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/theme/flex_theme_config.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/profile/account_routes.dart';
import 'package:mobile/features/profile/data/profile_repository.dart';
import 'package:mobile/features/profile/presentation/screens/complete_profile_screen.dart';
import 'package:mobile/features/profile/presentation/screens/profile_screen.dart';

import 'account_fakes.dart';

/// The Profile tab leads to every Account screen, and "Complete your
/// profile" still works on the shared form fields.
void main() {
  testWidgets('each Account entry opens its screen', (tester) async {
    final router = GoRouter(
      initialLocation: '/',
      routes: [
        GoRoute(
          path: '/',
          builder: (context, state) => const Scaffold(
            body: SingleChildScrollView(child: AccountActions()),
          ),
        ),
        GoRoute(
          path: '/account/:page',
          builder: (context, state) => Text('Opened ${state.uri.path}'),
        ),
      ],
    );
    addTearDown(router.dispose);
    await tester.pumpWidget(
      MaterialApp.router(theme: FlexThemeConfig.light(), routerConfig: router),
    );

    for (final (label, route) in [
      ('Edit profile', AccountRoutes.editProfile),
      ('Change password', AccountRoutes.changePassword),
      ('Mobile number and SMS', AccountRoutes.mobile),
      ('Two-step verification', AccountRoutes.security),
    ]) {
      await tester.tap(find.text(label));
      await tester.pumpAndSettle();
      expect(find.text('Opened $route'), findsOneWidget);
      router.pop();
      await tester.pumpAndSettle();
    }
  });

  testWidgets('complete profile saves through the shared fields', (
    tester,
  ) async {
    final repo = FakeProfileRepository(
      fakeProfile(
        mobile: null,
        birthDate: null,
        nationality: null,
        gender: null,
      ),
    );
    final container = ProviderContainer(
      overrides: [
        authStateProvider.overrideWith(SignedOutAuth.new),
        profileRepositoryProvider.overrideWithValue(repo),
      ],
    );
    addTearDown(container.dispose);
    tester.view.physicalSize = const Size(800, 1800);
    tester.view.devicePixelRatio = 2;
    addTearDown(tester.view.reset);

    await tester.pumpWidget(
      UncontrolledProviderScope(
        container: container,
        child: MaterialApp(
          theme: FlexThemeConfig.light(),
          home: const CompleteProfileScreen(),
        ),
      ),
    );
    await tester.pump();

    await tester.enterText(
      find.widgetWithText(TextFormField, 'Full name'),
      'Juan Dela Cruz',
    );
    await tester.enterText(
      find.widgetWithText(TextFormField, 'Mobile number'),
      '0917-123-4567',
    );
    await tester.enterText(
      find.widgetWithText(TextFormField, 'Birth date'),
      '1990-05-20',
    );
    await tester.tap(find.text('Nationality'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Filipino').last);
    await tester.pumpAndSettle();
    await tester.tap(find.text('Gender'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Female').last);
    await tester.pumpAndSettle();

    await tester.tap(find.text('Save and continue'));
    await tester.pump();

    expect(repo.saved.single, {
      'name': 'Juan Dela Cruz',
      'mobile': '09171234567',
      'birthDate': '1990-05-20',
      'nationality': 'Filipino',
      'gender': 'Female',
    });
  });
}
