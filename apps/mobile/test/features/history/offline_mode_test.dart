import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/network/network_status.dart';
import 'package:mobile/features/auth/data/models/user_model.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/bookings/presentation/widgets/cancel_booking_button.dart';
import 'package:mobile/features/history/data/history_cache.dart';
import 'package:mobile/features/history/data/history_failures.dart';
import 'package:mobile/features/history/data/history_service.dart';
import 'package:mobile/features/history/presentation/providers/history_providers.dart';
import 'package:mobile/features/history/presentation/screens/document_screen.dart';
import 'package:mobile/features/history/presentation/screens/transaction_detail_screen.dart';
import 'package:mobile/features/payments/data/payment_models.dart';
import 'package:mobile/shared/widgets/app_button.dart';
import 'package:qr_flutter/qr_flutter.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'fakes.dart';
import 'samples.dart';

/// Read-only offline mode (R023): what a client sees with no connection.
final _user = UserModel(id: 'user-1', name: 'Test', email: 't@example.com');

final String reference = summaryJson()['referenceNumber'] as String;
final String documentNumber = documentJson()['documentNumber'] as String;

const offlineNote =
    "You're offline. This needs a connection; try again when you're back "
    'online.';

Map<String, dynamic> unpaidJson() => {
  ...summaryJson(status: 'pending_payment', clientStatus: 'Pending'),
  'holdExpiresAt': DateTime.now()
      .add(const Duration(hours: 1))
      .toUtc()
      .toIso8601String(),
  'payment': null,
  'receipt': null,
  'documents': <Object?>[],
};

Future<void> pumpScreen(
  WidgetTester tester,
  FakeHistoryRepository repository,
  Widget screen, {
  bool offline = false,
}) async {
  tester.view.physicalSize = const Size(800, 3000);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.resetPhysicalSize);
  addTearDown(tester.view.resetDevicePixelRatio);

  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        historyRepositoryProvider.overrideWithValue(repository),
        currentUserProvider.overrideWithValue(_user),
        isOfflineProvider.overrideWithValue(offline),
        documentViewBuilderProvider.overrideWithValue(
          (file) => Text('PDF on screen: ${file.bytes.length} bytes'),
        ),
      ],
      child: MaterialApp(home: screen),
    ),
  );
  await tester.pumpAndSettle();
}

void main() {
  late FakeHistoryRepository repository;

  setUp(() {
    SharedPreferences.setMockInitialValues({});
    FlutterSecureStorage.setMockInitialValues({});
    repository = FakeHistoryRepository();
  });

  group('a booking with no connection', () {
    testWidgets('still shows its QR code and Reference Number from the '
        'saved copy, with when it was last updated', (tester) async {
      await HistoryCache(
        now: () => DateTime.utc(2026, 12, 2, 1),
      ).write('user-1', HistoryCache.bookingKey(98), unpaidJson());
      repository.onDetail = (_) async => throw const HistoryNetworkFailure();

      await pumpScreen(
        tester,
        repository,
        const TransactionDetailScreen(bookingId: 98),
        offline: true,
      );

      expect(find.byKey(ValueKey('qr:$reference')), findsOneWidget);
      expect(find.byType(QrImageView), findsOneWidget);
      expect(find.text(reference), findsOneWidget);
      // Manila time: 1:00 UTC is 9:00 AM in Manila.
      expect(
        find.textContaining('Last updated 9:00 AM on Wednesday, December 2'),
        findsOneWidget,
      );
    });

    testWidgets('a saved copy offers no Pay, Cancel or Reschedule, and says '
        'why', (tester) async {
      await HistoryCache().write(
        'user-1',
        HistoryCache.bookingKey(98),
        unpaidJson(),
      );
      repository.onDetail = (_) async => throw const HistoryNetworkFailure();

      await pumpScreen(
        tester,
        repository,
        const TransactionDetailScreen(bookingId: 98),
        offline: true,
      );

      expect(find.text('Pay now'), findsNothing);
      expect(find.byType(CancelBookingButton), findsNothing);
      expect(find.textContaining('Reschedule'), findsNothing);
      expect(
        find.textContaining(
          'Paying, cancelling and rescheduling need a '
          'connection',
        ),
        findsOneWidget,
      );
    });

    testWidgets('a page loaded before the connection dropped keeps its '
        'actions in view, disabled', (tester) async {
      repository.onDetail = (_) async => unpaidJson();

      await pumpScreen(
        tester,
        repository,
        const TransactionDetailScreen(bookingId: 98),
        offline: true,
      );

      final pay = tester.widget<AppButton>(
        find.ancestor(
          of: find.text('Pay now'),
          matching: find.byType(AppButton),
        ),
      );
      expect(pay.onPressed, isNull);

      final cancel = tester.widget<TextButton>(
        find.descendant(
          of: find.byType(CancelBookingButton),
          matching: find.byType(TextButton),
        ),
      );
      expect(cancel.onPressed, isNull);

      final reschedule = tester.widget<OutlinedButton>(
        find.ancestor(
          of: find.textContaining('Reschedule'),
          matching: find.byType(OutlinedButton),
        ),
      );
      expect(reschedule.onPressed, isNull);
      expect(find.text(offlineNote), findsWidgets);
    });

    testWidgets('the same page online has its actions enabled', (tester) async {
      repository.onDetail = (_) async => unpaidJson();

      await pumpScreen(
        tester,
        repository,
        const TransactionDetailScreen(bookingId: 98),
      );

      final pay = tester.widget<AppButton>(
        find.ancestor(
          of: find.text('Pay now'),
          matching: find.byType(AppButton),
        ),
      );
      expect(pay.onPressed, isNotNull);
      expect(find.text(offlineNote), findsNothing);
    });
  });

  group('a document with no connection', () {
    final args = DocumentArgs(documentId: 12, documentNumber: documentNumber);

    testWidgets('shows the details saved with My Documents, with when they '
        'were last updated', (tester) async {
      await HistoryCache(now: () => DateTime.utc(2026, 12, 2, 1)).write(
        'user-1',
        HistoryCache.documentsKey,
        {
          'documents': [documentJson()],
        },
      );
      repository.onDocumentPdf = (_, _) async =>
          throw const HistoryNetworkFailure();

      await pumpScreen(tester, repository, DocumentScreen(args: args));

      expect(
        find.byKey(const ValueKey('saved-document-details')),
        findsOneWidget,
      );
      expect(find.text('Document details'), findsOneWidget);
      expect(find.text(reference), findsOneWidget);
      expect(find.text('Manila'), findsOneWidget);
      expect(find.textContaining('The PDF needs a connection'), findsOneWidget);
      expect(find.textContaining('Last updated 9:00 AM'), findsOneWidget);
      // Still a way to try again once back online.
      expect(find.text('Try again'), findsOneWidget);
    });

    testWidgets('a refusal from the server shows no saved details', (
      tester,
    ) async {
      await HistoryCache().write('user-1', HistoryCache.documentsKey, {
        'documents': [documentJson()],
      });
      repository.onDocumentPdf = (_, _) async =>
          throw refusal('This document is not available.', 404);

      await pumpScreen(tester, repository, DocumentScreen(args: args));

      expect(
        find.byKey(const ValueKey('saved-document-details')),
        findsNothing,
      );
      expect(find.text('This document is not available.'), findsOneWidget);
    });

    testWidgets('online, the PDF shows as before', (tester) async {
      repository.onDocumentPdf = (_, number) async => ReceiptFile(
        fileName: '$number.pdf',
        bytes: Uint8List.fromList(List<int>.filled(16, 1)),
      );

      await pumpScreen(tester, repository, DocumentScreen(args: args));

      expect(find.textContaining('PDF on screen'), findsOneWidget);
      expect(
        find.byKey(const ValueKey('saved-document-details')),
        findsNothing,
      );
    });
  });

  group('the saved document lookup', () {
    test('finds a document in the saved list, or nothing', () async {
      final cache = HistoryCache(now: () => DateTime.utc(2026, 12, 2, 1));
      final service = HistoryService(repository: repository, cache: cache);

      expect(await service.savedDocument('user-1', 12), isNull);

      await cache.write('user-1', HistoryCache.documentsKey, {
        'documents': [documentJson()],
      });

      final saved = await service.savedDocument('user-1', 12);
      expect(saved, isNotNull);
      expect(saved!.value.documentNumber, documentNumber);
      expect(saved.cachedAt, DateTime.utc(2026, 12, 2, 1));
      expect(await service.savedDocument('user-1', 13), isNull);
      expect(await service.savedDocument('user-2', 12), isNull);
      // It never asks the server.
      expect(repository.documentsFetches, 0);
    });
  });
}
