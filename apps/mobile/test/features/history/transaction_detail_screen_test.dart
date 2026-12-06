import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/navigation/app_router.dart';
import 'package:mobile/features/auth/data/models/user_model.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/history/data/history_cache.dart';
import 'package:mobile/features/history/data/history_failures.dart';
import 'package:mobile/features/history/presentation/providers/history_providers.dart';
import 'package:mobile/features/history/presentation/screens/document_screen.dart';
import 'package:mobile/features/history/presentation/screens/transaction_detail_screen.dart';
import 'package:mobile/features/payments/presentation/providers/pay_controller.dart';
import 'package:mobile/features/payments/presentation/screens/receipt_screen.dart';
import 'package:qr_flutter/qr_flutter.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'fakes.dart';
import 'samples.dart';

final _user = UserModel(id: 'user-1', name: 'Test', email: 't@example.com');

late SharedPreferences prefs;

/// What the stub routes saw.
class Seen {
  DocumentArgs? document;
  ReceiptArgs? receipt;
  PayArgs? pay;
}

Future<void> pump(
  WidgetTester tester,
  FakeHistoryRepository repository, {
  Seen? seen,
  int bookingId = 98,
}) async {
  tester.view.physicalSize = const Size(800, 3000);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.resetPhysicalSize);
  addTearDown(tester.view.resetDevicePixelRatio);

  final router = GoRouter(
    initialLocation: AppRoutes.transaction(bookingId),
    routes: [
      GoRoute(
        path: AppRoutes.transactionDetail,
        builder: (context, state) => TransactionDetailScreen(
          bookingId: int.parse(state.pathParameters['bookingId']!),
        ),
      ),
      GoRoute(
        path: AppRoutes.receipt,
        builder: (context, state) {
          seen?.receipt = state.extra as ReceiptArgs;
          return const Scaffold(body: Text('RECEIPT SCREEN'));
        },
      ),
      GoRoute(
        path: AppRoutes.document,
        builder: (context, state) {
          seen?.document = state.extra as DocumentArgs;
          return const Scaffold(body: Text('DOCUMENT SCREEN'));
        },
      ),
      GoRoute(
        path: AppRoutes.pay,
        builder: (context, state) {
          seen?.pay = state.extra as PayArgs;
          return Scaffold(
            body: TextButton(
              onPressed: () => context.pop(),
              child: const Text('PAY SCREEN'),
            ),
          );
        },
      ),
    ],
  );

  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        historyRepositoryProvider.overrideWithValue(repository),
        historyCacheProvider.overrideWith((ref) async => HistoryCache()),
        currentUserProvider.overrideWithValue(_user),
      ],
      child: MaterialApp.router(routerConfig: router),
    ),
  );
  await tester.pumpAndSettle();
}

/// A paid booking with no receipt, payment or documents yet.
Map<String, dynamic> bareJson({
  String status = 'pending_payment',
  String clientStatus = 'Pending',
  bool payOnsite = false,
  String? holdExpiresAt,
}) => {
  ...summaryJson(status: status, clientStatus: clientStatus),
  'payOnsite': payOnsite,
  'holdExpiresAt': holdExpiresAt,
  'payment': null,
  'receipt': null,
  'documents': <Object?>[],
};

void main() {
  late FakeHistoryRepository repository;

  setUp(() async {
    SharedPreferences.setMockInitialValues({});
    FlutterSecureStorage.setMockInitialValues({});
    prefs = await SharedPreferences.getInstance();
    repository = FakeHistoryRepository();
  });

  testWidgets('shows the QR code of the Reference Number, drawn on the phone', (
    tester,
  ) async {
    repository.onDetail = (id) async {
      expect(id, 98);
      return detailJson();
    };
    await pump(tester, repository);

    expect(find.byKey(const ValueKey('qr:QSPS-261202-R98T4S')), findsOneWidget);
    expect(find.text('QSPS-261202-R98T4S'), findsOneWidget);
    expect(
      find.text('Show this QR code at the Bureau of Quarantine.'),
      findsOneWidget,
    );
  });

  testWidgets('lists the Services with their slots, status and fees', (
    tester,
  ) async {
    repository.onDetail = (_) async => detailJson();
    await pump(tester, repository);

    expect(find.text('Services'), findsOneWidget);
    expect(find.text('Physical Examination'), findsWidgets);
    expect(
      find.textContaining(
        'Manila · Thursday, December 3, 2026 · 8:00 AM – 12:00 PM · Booked',
      ),
      findsOneWidget,
    );
    expect(find.text('₱500.00'), findsOneWidget);
  });

  testWidgets('shows how it was paid', (tester) async {
    repository.onDetail = (_) async => detailJson();
    await pump(tester, repository);

    expect(find.text('Payment'), findsOneWidget);
    expect(find.text('GCash'), findsOneWidget);
    expect(find.text('₱15.00'), findsOneWidget);
    expect(find.text('Total'), findsWidgets);
  });

  testWidgets('opens the e-Receipt with its payment id and number', (
    tester,
  ) async {
    repository.onDetail = (_) async => detailJson();
    final seen = Seen();
    await pump(tester, repository, seen: seen);

    expect(find.text('QSPS-R-261202-000033'), findsOneWidget);
    await tester.scrollUntilVisible(
      find.text('View e-Receipt'),
      300,
      scrollable: find.byType(Scrollable).first,
    );
    await tester.tap(find.text('View e-Receipt'));
    await tester.pumpAndSettle();

    expect(find.text('RECEIPT SCREEN'), findsOneWidget);
    expect(seen.receipt?.paymentId, 33);
    expect(seen.receipt?.receiptNumber, 'QSPS-R-261202-000033');
  });

  testWidgets('lists the documents issued for the booking', (tester) async {
    repository.onDetail = (_) async => detailJson();
    await pump(tester, repository);

    await tester.scrollUntilVisible(
      find.text('PEC-MNL-000012'),
      300,
      scrollable: find.byType(Scrollable).first,
    );
    expect(find.text('Documents'), findsOneWidget);
    expect(find.text('Medical certificate'), findsOneWidget);
    expect(find.text('Valid'), findsOneWidget);
  });

  testWidgets('tapping a document opens it', (tester) async {
    repository.onDetail = (_) async => detailJson();
    final seen = Seen();
    await pump(tester, repository, seen: seen);

    await tester.scrollUntilVisible(
      find.text('PEC-MNL-000012'),
      300,
      scrollable: find.byType(Scrollable).first,
    );
    await tester.tap(find.text('PEC-MNL-000012'));
    await tester.pumpAndSettle();

    expect(find.text('DOCUMENT SCREEN'), findsOneWidget);
    expect(seen.document?.documentId, 12);
    expect(seen.document?.documentNumber, 'PEC-MNL-000012');
  });

  testWidgets(
    'a booking with nothing paid has no payment, receipt or documents',
    (tester) async {
      repository.onDetail = (_) async => bareJson(
        holdExpiresAt: DateTime.now()
            .add(const Duration(hours: 1))
            .toUtc()
            .toIso8601String(),
      );
      await pump(tester, repository);

      expect(find.text('Waiting for payment'), findsOneWidget);
      expect(find.text('Payment'), findsNothing);
      expect(find.text('e-Receipt'), findsNothing);
      expect(find.text('Documents'), findsNothing);
    },
  );

  testWidgets('an unpaid booking can be paid from here', (tester) async {
    final hold = DateTime.now().add(const Duration(hours: 1)).toUtc();
    repository.onDetail = (_) async =>
        bareJson(holdExpiresAt: hold.toIso8601String());
    final seen = Seen();
    await pump(tester, repository, seen: seen);

    expect(find.textContaining('Pay by'), findsOneWidget);
    await tester.tap(find.text('Pay now'));
    await tester.pumpAndSettle();

    expect(find.text('PAY SCREEN'), findsOneWidget);
    expect(seen.pay?.bookingId, 98);
    expect(seen.pay?.referenceNumber, 'QSPS-261202-R98T4S');

    // Coming back reloads the booking, which may be paid by now.
    final before = repository.detailFetches;
    await tester.tap(find.text('PAY SCREEN'));
    await tester.pumpAndSettle();
    expect(repository.detailFetches, greaterThan(before));
  });

  testWidgets('a booking paid at the cashier has no Pay now button', (
    tester,
  ) async {
    repository.onDetail = (_) async => bareJson(payOnsite: true);
    await pump(tester, repository);

    expect(find.text('Pay now'), findsNothing);
    expect(find.textContaining('pay at the BOQ cashier'), findsOneWidget);
  });

  testWidgets('a booking whose hold ran out has no Pay now button', (
    tester,
  ) async {
    repository.onDetail = (_) async => bareJson(
      holdExpiresAt: DateTime.now()
          .subtract(const Duration(minutes: 5))
          .toUtc()
          .toIso8601String(),
    );
    await pump(tester, repository);

    expect(find.text('Pay now'), findsNothing);
  });

  testWidgets('a cancelled booking says its QR code is no longer used', (
    tester,
  ) async {
    repository.onDetail = (_) async =>
        bareJson(status: 'cancelled', clientStatus: 'Cancelled');
    await pump(tester, repository);

    expect(find.byType(QrImageView), findsNothing);
    expect(
      find.text('This booking is cancelled, so its QR code is no longer used.'),
      findsOneWidget,
    );
    expect(find.text('QSPS-261202-R98T4S'), findsOneWidget);
    expect(find.text('Pay now'), findsNothing);
  });

  testWidgets(
    'with no connection a booking viewed before still shows its QR code',
    (tester) async {
      await HistoryCache(
        now: () => DateTime.utc(2026, 12, 2, 1),
      ).write('user-1', 'booking.98', detailJson());
      repository.onDetail = (_) async => throw const HistoryNetworkFailure();
      await pump(tester, repository);

      expect(
        find.textContaining('Showing your saved copy. Last updated'),
        findsOneWidget,
      );
      expect(find.textContaining('may be out of date'), findsOneWidget);
      expect(
        find.byKey(const ValueKey('qr:QSPS-261202-R98T4S')),
        findsOneWidget,
      );
      expect(find.text('QSPS-261202-R98T4S'), findsOneWidget);
    },
  );

  testWidgets('a saved copy of an unpaid booking offers no Pay now', (
    tester,
  ) async {
    await HistoryCache().write(
      'user-1',
      'booking.98',
      bareJson(
        holdExpiresAt: DateTime.now()
            .add(const Duration(hours: 1))
            .toUtc()
            .toIso8601String(),
      ),
    );
    repository.onDetail = (_) async => throw const HistoryNetworkFailure();
    await pump(tester, repository);

    expect(find.text('Pay now'), findsNothing);
  });

  testWidgets(
    'a booking that is not the client\'s says so, with no saved copy',
    (tester) async {
      await HistoryCache().write('user-1', 'booking.98', detailJson());
      repository.onDetail = (_) async =>
          throw refusal('Booking not found', 404);
      await pump(tester, repository);

      expect(find.text('Booking not found'), findsOneWidget);
      expect(find.byType(QrImageView), findsNothing);
      expect(await HistoryCache().read('user-1', 'booking.98'), isNull);
    },
  );

  // RON-291: the booking says whether the client may reschedule.
  testWidgets('a paid booking with a booked item offers Reschedule', (
    tester,
  ) async {
    repository.onDetail = (_) async => {
      ...bareJson(status: 'paid', clientStatus: 'Paid'),
      'clientRescheduleEnabled': true,
    };
    await pump(tester, repository);

    expect(find.text('Change a time'), findsOneWidget);
    expect(find.text('Reschedule Physical Examination'), findsOneWidget);
  });

  testWidgets('hides Reschedule when client rescheduling is turned off', (
    tester,
  ) async {
    repository.onDetail = (_) async => {
      ...bareJson(status: 'paid', clientStatus: 'Paid'),
      'clientRescheduleEnabled': false,
    };
    await pump(tester, repository);

    expect(find.text('Physical Examination'), findsWidgets);
    expect(find.text('Change a time'), findsNothing);
    expect(find.text('Reschedule Physical Examination'), findsNothing);
  });

  testWidgets('a failed load can be tried again', (tester) async {
    var tries = 0;
    repository.onDetail = (_) async {
      tries++;
      if (tries == 1) throw const HistoryNetworkFailure();
      return detailJson();
    };
    await pump(tester, repository);

    await tester.tap(find.text('Try again'));
    await tester.pumpAndSettle();

    expect(find.byType(QrImageView), findsOneWidget);
    expect(tries, 2);
  });
}
