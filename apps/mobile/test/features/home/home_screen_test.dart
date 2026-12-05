import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/announcements/data/active_announcement.dart';
import 'package:mobile/features/home/presentation/widgets/settings_tab.dart';

import 'home_harness.dart';

/// The signed-in shell: bottom navigation, the Home tab and the Account tab.
void main() {
  final inThreeDays = DateTime.now().toUtc().add(const Duration(days: 3));

  testWidgets('the bottom bar offers Home, Bookings, Scan, Documents and '
      'Account', (tester) async {
    await pumpHome(tester);

    final bar = find.byType(NavigationBar);
    for (final label in ['Home', 'Bookings', 'Scan', 'Documents', 'Account']) {
      expect(
        find.descendant(of: bar, matching: find.text(label)),
        findsOneWidget,
      );
    }
  });

  testWidgets('Home shows the next visit with its QR code, quick actions and '
      'the announcement', (tester) async {
    await pumpHome(
      tester,
      bookings: [paidBooking(startsAt: inThreeDays)],
      announcement: ActiveAnnouncement(
        id: 1,
        title: 'Free vaccination week',
        mediaType: 'video',
        mediaPath: '/announcements/1/media',
        updatedAt: DateTime.utc(2026, 12, 1),
      ),
    );

    expect(find.text('Your next visit'), findsOneWidget);
    expect(find.text('Medical certificate'), findsOneWidget);
    expect(find.text('QSPS-DEMOAB-X7Y8Z9'), findsOneWidget);
    expect(
      // Read out as part of the card, which is one button.
      find.bySemanticsLabel(
        RegExp('QR code for Reference Number QSPS-DEMOAB-X7Y8Z9'),
      ),
      findsOneWidget,
    );
    expect(find.text('Quick actions'), findsOneWidget);
    expect(find.text('Book a service'), findsOneWidget);

    await tester.scrollUntilVisible(find.text('Free vaccination week'), 200);
    expect(find.text('Free vaccination week'), findsOneWidget);

    // The template cards are gone from Home.
    expect(find.text('Member Since'), findsNothing);
    expect(find.text('Take a Tour'), findsNothing);
  });

  testWidgets('with no visit ahead, Home offers to book one', (tester) async {
    await pumpHome(
      tester,
      bookings: [
        paidBooking(startsAt: DateTime.utc(2020, 1, 1)),
        paidBooking(id: 8, status: 'cancelled', startsAt: inThreeDays),
      ],
    );

    expect(find.text('No upcoming visit'), findsOneWidget);
    await tester.tap(find.widgetWithText(FilledButton, 'Book a service').first);
    await tester.pumpAndSettle();
    expect(find.text('WIZARD OPENED'), findsOneWidget);
  });

  testWidgets('tapping the next visit opens that booking', (tester) async {
    await pumpHome(tester, bookings: [paidBooking(startsAt: inThreeDays)]);

    await tester.tap(find.text('Medical certificate'));
    await tester.pumpAndSettle();

    expect(find.text('DETAIL 7 OPENED'), findsOneWidget);
  });

  testWidgets('Scan opens the scanner on top and back returns to the same '
      'tab', (tester) async {
    await pumpHome(tester);

    await tester.tap(find.text('Scan'));
    await tester.pumpAndSettle();
    expect(find.text('SCANNER OPENED'), findsOneWidget);

    await tester.pageBack();
    await tester.pumpAndSettle();
    expect(find.text('SCANNER OPENED'), findsNothing);
    expect(find.text('Your next visit'), findsOneWidget);
  });

  testWidgets('Android back on another tab returns to Home first', (
    tester,
  ) async {
    await pumpHome(tester);

    await tester.tap(find.text('Account'));
    await tester.pumpAndSettle();
    expect(find.text('Edit profile'), findsOneWidget);

    final handled = await tester.binding.handlePopRoute();
    await tester.pumpAndSettle();

    expect(handled, isTrue);
    final bar = tester.widget<NavigationBar>(find.byType(NavigationBar));
    expect(bar.selectedIndex, 0);
  });

  testWidgets('a quick action switches to the Bookings tab', (tester) async {
    await pumpHome(tester);

    await tester.tap(find.text('My bookings'));
    await tester.pumpAndSettle();

    final bar = tester.widget<NavigationBar>(find.byType(NavigationBar));
    expect(bar.selectedIndex, 1);
    expect(find.widgetWithText(AppBar, 'My bookings'), findsOneWidget);
    // One tap to book from the Bookings tab.
    expect(find.widgetWithText(FloatingActionButton, 'Book'), findsOneWidget);
  });

  testWidgets('Account shows who is signed in and opens the Account screens', (
    tester,
  ) async {
    await pumpHome(tester);
    await tester.tap(find.text('Account'));
    await tester.pumpAndSettle();

    expect(find.text('Juana Dela Cruz'), findsOneWidget);
    expect(find.text('juana@example.test'), findsOneWidget);
    expect(find.textContaining('Member since'), findsOneWidget);

    for (final (label, page) in [
      ('Edit profile', 'profile'),
      ('Change password', 'password'),
      ('Mobile number and SMS', 'mobile'),
      ('Two-step verification', 'security'),
    ]) {
      final entry = find.text(label);
      await tester.ensureVisible(entry);
      await tester.tap(entry);
      await tester.pumpAndSettle();
      expect(find.text('ACCOUNT $page OPENED'), findsOneWidget);
      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();
    }
  });

  testWidgets('Account has no tour; Reset onboarding is only in test builds', (
    tester,
  ) async {
    await pumpHome(tester);
    await tester.tap(find.text('Account'));
    await tester.pumpAndSettle();

    expect(find.text('Take a Tour'), findsNothing);
    await tester.scrollUntilVisible(find.text('Sign out'), 200);
    expect(
      find.text('Reset onboarding'),
      showResetOnboarding ? findsOneWidget : findsNothing,
    );
  });

  test('Reset onboarding is hidden in release builds', () {
    expect(showResetOnboarding, !kReleaseMode);
  });
}
