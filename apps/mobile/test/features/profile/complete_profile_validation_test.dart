import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/flex_theme_config.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/profile/data/client_profile.dart';
import 'package:mobile/features/profile/data/profile_repository.dart';
import 'package:mobile/features/profile/presentation/screens/complete_profile_screen.dart';

import 'account_fakes.dart';

/// RON-273 AC1, AC4, AC5: "Complete your profile" checks every field on
/// submit, shows each error under its field, takes the user to the first
/// wrong one, and sends one request however fast Save is tapped.
/// Holds every save until [release] is called, like a slow network.
class _SlowProfileRepository extends FakeProfileRepository {
  _SlowProfileRepository(super.profile);

  final _gate = Completer<void>();
  void release() => _gate.complete();

  @override
  Future<ClientProfile> updateProfile({
    required String name,
    required String mobile,
    required String birthDate,
    required String nationality,
    required String gender,
  }) async {
    final result = super.updateProfile(
      name: name,
      mobile: mobile,
      birthDate: birthDate,
      nationality: nationality,
      gender: gender,
    );
    await _gate.future;
    return result;
  }
}

void main() {
  late _SlowProfileRepository repo;

  Future<void> pump(WidgetTester tester, {Size size = const Size(400, 800)}) {
    repo = _SlowProfileRepository(
      fakeProfile(
        name: '',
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
    tester.view.physicalSize = size * 2;
    tester.view.devicePixelRatio = 2;
    addTearDown(tester.view.reset);
    return tester.pumpWidget(
      UncontrolledProviderScope(
        container: container,
        child: MaterialApp(
          theme: FlexThemeConfig.light(),
          home: const CompleteProfileScreen(),
        ),
      ),
    );
  }

  Finder field(String label) => find.widgetWithText(TextFormField, label);

  /// The error a text field shows under itself (the field's own error line
  /// is kept empty-sized by AppTextField).
  Finder error(String text) => find.byWidgetPredicate(
    (w) =>
        w is Text &&
        w.key == const ValueKey('app-text-field-error') &&
        w.data == text,
  );

  bool hasFocus(WidgetTester tester, String label) {
    final editable = tester.widget<EditableText>(
      find.descendant(of: field(label), matching: find.byType(EditableText)),
    );
    return editable.focusNode.hasFocus;
  }

  Future<void> save(WidgetTester tester) async {
    final button = find.text('Save and continue');
    await tester.ensureVisible(button);
    await tester.tap(button);
    await tester.pumpAndSettle();
  }

  testWidgets('empty submit: every error shows and Full name gets focus', (
    tester,
  ) async {
    await pump(tester);
    await save(tester);

    expect(error('Name is required'), findsOneWidget);
    expect(error('Enter a valid mobile number'), findsOneWidget);
    expect(find.text('Nationality is required'), findsOneWidget);
    expect(find.text('Gender is required'), findsOneWidget);
    expect(hasFocus(tester, 'Full name'), isTrue);
    expect(repo.saved, isEmpty);
  });

  testWidgets('only the mobile number is wrong: it gets the focus', (
    tester,
  ) async {
    await pump(tester);
    await tester.enterText(field('Full name'), 'Juan Dela Cruz');
    await tester.enterText(field('Mobile number'), '12345');
    await save(tester);

    expect(error('Name is required'), findsNothing);
    expect(error('Enter a valid mobile number'), findsOneWidget);
    expect(hasFocus(tester, 'Mobile number'), isTrue);
    expect(repo.saved, isEmpty);
  });

  testWidgets('a fixed error clears as the user types', (tester) async {
    await pump(tester);
    await save(tester);
    expect(error('Name is required'), findsOneWidget);

    await tester.enterText(field('Full name'), 'Juan');
    await tester.pumpAndSettle();
    expect(error('Name is required'), findsNothing);
  });

  testWidgets('a small phone at 200% text shows the form without overflow', (
    tester,
  ) async {
    tester.platformDispatcher.textScaleFactorTestValue = 2;
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    await pump(tester, size: const Size(360, 640));
    await save(tester);
    expect(tester.takeException(), isNull);
  });

  testWidgets('double-tapping Save sends one request', (tester) async {
    await pump(tester, size: const Size(400, 1400));
    await tester.enterText(field('Full name'), 'Juan Dela Cruz');
    await tester.enterText(field('Mobile number'), '0917 123 4567');
    await tester.enterText(field('Birth date'), '1990-05-20');
    await tester.tap(find.text('Nationality'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Filipino').last);
    await tester.pumpAndSettle();
    await tester.tap(find.text('Gender'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Female').last);
    await tester.pumpAndSettle();

    final button = find.text('Save and continue');
    final where = tester.getCenter(button);
    await tester.tapAt(where);
    await tester.pump();
    // The button now shows it is busy; a second tap on it does nothing.
    await tester.tapAt(where);
    await tester.pump();
    repo.release();
    await tester.pumpAndSettle();

    expect(repo.saved, hasLength(1));
  });
}
