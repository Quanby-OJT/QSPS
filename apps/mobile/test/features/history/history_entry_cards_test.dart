import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/navigation/app_router.dart';
import 'package:mobile/features/history/presentation/widgets/booking_qr_card.dart';
import 'package:mobile/features/history/presentation/widgets/history_entry_cards.dart';
import 'package:mobile/features/history/presentation/widgets/history_widgets.dart';
import 'package:mobile/features/bookings/data/booking_models.dart';

import 'samples.dart';

void main() {
  Future<void> pumpHome(WidgetTester tester) async {
    final router = GoRouter(
      routes: [
        GoRoute(
          path: '/',
          builder: (context, state) =>
              const Scaffold(body: HistoryEntryCards()),
        ),
        GoRoute(
          path: AppRoutes.transactions,
          builder: (context, state) =>
              const Scaffold(body: Text('TRANSACTIONS OPENED')),
        ),
        GoRoute(
          path: AppRoutes.documents,
          builder: (context, state) =>
              const Scaffold(body: Text('DOCUMENTS OPENED')),
        ),
        GoRoute(
          path: AppRoutes.scan,
          builder: (context, state) =>
              const Scaffold(body: Text('SCANNER OPENED')),
        ),
      ],
    );
    await tester.pumpWidget(MaterialApp.router(routerConfig: router));
  }

  testWidgets('My Transactions on the Home tab opens the list', (tester) async {
    await pumpHome(tester);

    expect(find.text('My Transactions'), findsOneWidget);
    await tester.tap(find.text('My Transactions'));
    await tester.pumpAndSettle();

    expect(find.text('TRANSACTIONS OPENED'), findsOneWidget);
  });

  testWidgets('My Documents on the Home tab opens the list', (tester) async {
    await pumpHome(tester);

    expect(find.text('My Documents'), findsOneWidget);
    await tester.tap(find.text('My Documents'));
    await tester.pumpAndSettle();

    expect(find.text('DOCUMENTS OPENED'), findsOneWidget);
  });

  testWidgets('Verify a document on the Home tab opens the scanner', (
    tester,
  ) async {
    await pumpHome(tester);

    expect(find.text('Verify a document'), findsOneWidget);
    await tester.tap(find.text('Verify a document'));
    await tester.pumpAndSettle();

    expect(find.text('SCANNER OPENED'), findsOneWidget);
  });

  group('the QR code', () {
    test('is shown while a booking is still live', () {
      for (final status in [
        'pending_approval',
        'pending_payment',
        'paid',
        'completed',
        'refund_requested',
      ]) {
        expect(BookingQrCard.showsQr(status), isTrue, reason: status);
      }
    });

    test('is not shown once a booking has ended', () {
      for (final status in ['cancelled', 'rejected', 'forfeited', 'refunded']) {
        expect(BookingQrCard.showsQr(status), isFalse, reason: status);
      }
    });
  });

  group('tones and summaries', () {
    test('bookings are coloured by how they stand', () {
      expect(bookingTone('paid'), StatusTone.good);
      expect(bookingTone('pending_payment'), StatusTone.waiting);
      expect(bookingTone('cancelled'), StatusTone.bad);
      expect(bookingTone('refunded'), StatusTone.neutral);
    });

    test('documents are coloured by their status', () {
      expect(documentTone('valid'), StatusTone.good);
      expect(documentTone('revoked'), StatusTone.bad);
      expect(documentTone('superseded'), StatusTone.neutral);
    });

    test('a booking row names its first Service and counts the rest', () {
      final one = [BookingItem.fromJson(itemJson())];
      final three = [
        BookingItem.fromJson(itemJson(id: 1)),
        BookingItem.fromJson(itemJson(id: 2)),
        BookingItem.fromJson(itemJson(id: 3)),
      ];
      expect(servicesSummary(one), 'Physical Examination');
      expect(servicesSummary(three), 'Physical Examination + 2 more');
      expect(servicesSummary(const []), 'No services listed');
    });
  });
}
