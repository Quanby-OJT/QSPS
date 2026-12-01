import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/support/data/support_contacts.dart';
import 'package:mobile/features/support/presentation/providers/support_contacts_provider.dart';
import 'package:mobile/features/support/presentation/screens/help_screen.dart';

Future<void> _pump(WidgetTester tester, SupportLookup lookup) async {
  await tester.pumpWidget(
    ProviderScope(
      overrides: [supportContactsProvider.overrideWith((ref) async => lookup)],
      child: const MaterialApp(home: HelpScreen()),
    ),
  );
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('shows each published contact detail', (tester) async {
    await _pump(
      tester,
      const SupportLookup.loaded(
        SupportContacts(
          phone: '+63 2 8123 4567',
          email: 'help@boq.gov.ph',
          ticketUrl: 'https://boq.gov.ph/tickets',
          hours: 'Mon-Fri, 8am-5pm',
        ),
      ),
    );

    expect(find.text('+63 2 8123 4567'), findsOneWidget);
    expect(find.text('help@boq.gov.ph'), findsOneWidget);
    expect(find.text('Send a ticket'), findsOneWidget);
    expect(find.text('Mon-Fri, 8am-5pm'), findsOneWidget);
  });

  testWidgets('shows only what is published', (tester) async {
    await _pump(
      tester,
      const SupportLookup.loaded(SupportContacts(email: 'help@boq.gov.ph')),
    );

    expect(find.text('help@boq.gov.ph'), findsOneWidget);
    expect(find.text('Phone'), findsNothing);
    expect(find.text('Service hours'), findsNothing);
  });

  testWidgets('says so when nothing is published', (tester) async {
    await _pump(tester, const SupportLookup.loaded(SupportContacts()));

    expect(
      find.text('No contact details have been published yet.'),
      findsOneWidget,
    );
  });

  testWidgets('offers a retry when the details cannot be loaded', (
    tester,
  ) async {
    await _pump(tester, const SupportLookup.failed());

    expect(find.textContaining('could not load'), findsOneWidget);
    expect(find.text('Try again'), findsOneWidget);
  });
}
