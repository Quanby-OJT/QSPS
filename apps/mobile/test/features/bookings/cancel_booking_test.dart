import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/navigation/app_router.dart';
import 'package:mobile/features/auth/data/models/user_model.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/bookings/data/booking_endpoints.dart';
import 'package:mobile/features/bookings/data/booking_failures.dart';
import 'package:mobile/features/bookings/data/booking_models.dart';
import 'package:mobile/features/bookings/data/bookings_repository.dart';
import 'package:mobile/features/bookings/presentation/providers/bookings_providers.dart';
import 'package:mobile/features/bookings/presentation/widgets/cancel_booking_button.dart';
import 'package:mobile/features/bookings/presentation/widgets/unpaid_booking_card.dart';
import 'package:mobile/features/history/data/history_cache.dart';
import 'package:mobile/features/history/presentation/providers/history_providers.dart';
import 'package:mobile/features/history/presentation/screens/transaction_detail_screen.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../history/fakes.dart';
import '../history/samples.dart';

/// A bookings repository whose unpaid booking and cancel answer the test sets.
class CancelFakeRepository extends BookingsRepository {
  CancelFakeRepository({required this.unpaid, this.onCancel}) : super(Dio());

  Booking? unpaid;
  Future<Booking> Function(int bookingId)? onCancel;
  final List<int> cancelled = [];

  @override
  Future<Booking?> unpaidBooking() async => unpaid;

  @override
  Future<Booking> cancelBooking(int bookingId) async {
    cancelled.add(bookingId);
    final result = await onCancel!(bookingId);
    unpaid = null;
    return result;
  }
}

BookingItem _item() => BookingItem(
  id: 1,
  serviceId: 3,
  serviceName: 'Physical Examination',
  locationId: 2,
  locationName: 'Manila',
  scheduleSlotId: 10,
  startsAt: DateTime.utc(2030, 3, 4),
  endsAt: DateTime.utc(2030, 3, 4, 2),
  feeCentavos: 50000,
  rescheduleCount: 0,
  status: 'booked',
);

Booking _booking({String status = 'pending_payment'}) => Booking(
  id: 41,
  referenceNumber: 'QSPS-261202-AB12CD',
  status: status,
  totalCentavos: 50000,
  holdExpiresAt: DateTime.utc(2030, 3, 3, 10),
  payOnsite: false,
  items: [_item()],
);

Future<void> _pumpCard(WidgetTester tester, CancelFakeRepository repo) async {
  await tester.pumpWidget(
    ProviderScope(
      overrides: [bookingsRepositoryProvider.overrideWithValue(repo)],
      child: const MaterialApp(
        home: Scaffold(body: SingleChildScrollView(child: UnpaidBookingCard())),
      ),
    ),
  );
  await tester.pumpAndSettle();
}

void main() {
  test('the cancel endpoint is POST /bookings/{id}/cancel', () {
    expect(BookingEndpoints.cancel(41), endsWith('/bookings/41/cancel'));
  });

  group('Home card', () {
    testWidgets('a booking awaiting payment offers Cancel booking', (
      tester,
    ) async {
      await _pumpCard(tester, CancelFakeRepository(unpaid: _booking()));
      expect(find.text('Cancel booking'), findsOneWidget);
    });

    testWidgets('backing out of the dialog keeps the booking', (tester) async {
      final repo = CancelFakeRepository(
        unpaid: _booking(),
        onCancel: (_) async => _booking(status: 'cancelled'),
      );
      await _pumpCard(tester, repo);

      await tester.tap(find.text('Cancel booking'));
      await tester.pumpAndSettle();
      expect(find.text('Cancel this booking?'), findsOneWidget);
      expect(find.textContaining('QSPS-261202-AB12CD'), findsWidgets);

      await tester.tap(find.text('Keep booking'));
      await tester.pumpAndSettle();

      expect(repo.cancelled, isEmpty);
      expect(find.text('Booking awaiting payment'), findsOneWidget);
    });

    testWidgets(
      'confirming cancels, says the slot is released, and the card goes away '
      'so a new booking can be made',
      (tester) async {
        final repo = CancelFakeRepository(
          unpaid: _booking(),
          onCancel: (_) async => _booking(status: 'cancelled'),
        );
        await _pumpCard(tester, repo);

        await tester.tap(find.text('Cancel booking'));
        await tester.pumpAndSettle();
        await tester.tap(
          find.descendant(
            of: find.byType(Dialog),
            matching: find.text('Cancel booking'),
          ),
        );
        await tester.pumpAndSettle();

        expect(repo.cancelled, [41]);
        expect(find.text('Booking cancelled'), findsOneWidget);
        expect(find.textContaining('slot released'), findsOneWidget);
        expect(find.textContaining('new booking now'), findsOneWidget);
        // The unpaid booking was fetched again and is gone.
        expect(find.text('Booking awaiting payment'), findsNothing);
      },
    );

    testWidgets('a refusal shows the server sentence and keeps the card', (
      tester,
    ) async {
      final repo = CancelFakeRepository(
        unpaid: _booking(),
        onCancel: (_) async => throw const BookingFailure(
          'A payment for this booking is still being processed.',
          status: 409,
        ),
      );
      await _pumpCard(tester, repo);

      await tester.tap(find.text('Cancel booking'));
      await tester.pumpAndSettle();
      await tester.tap(
        find.descendant(
          of: find.byType(Dialog),
          matching: find.text('Cancel booking'),
        ),
      );
      await tester.pumpAndSettle();

      expect(
        find.text('A payment for this booking is still being processed.'),
        findsOneWidget,
      );
      expect(find.text('Booking awaiting payment'), findsOneWidget);
    });

    testWidgets('a lost connection asks to check before trying again', (
      tester,
    ) async {
      final repo = CancelFakeRepository(
        unpaid: _booking(),
        onCancel: (_) async => throw const BookingNetworkFailure(),
      );
      await _pumpCard(tester, repo);

      await tester.tap(find.text('Cancel booking'));
      await tester.pumpAndSettle();
      await tester.tap(
        find.descendant(
          of: find.byType(Dialog),
          matching: find.text('Cancel booking'),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text(kCancelConnectionLostMessage), findsOneWidget);
    });
  });

  group('Booking detail', () {
    late FakeHistoryRepository history;

    setUp(() async {
      SharedPreferences.setMockInitialValues({});
      FlutterSecureStorage.setMockInitialValues({});
      history = FakeHistoryRepository();
    });

    Future<void> pumpDetail(
      WidgetTester tester,
      CancelFakeRepository bookings,
    ) async {
      tester.view.physicalSize = const Size(800, 3000);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      final router = GoRouter(
        initialLocation: AppRoutes.transaction(98),
        routes: [
          GoRoute(
            path: AppRoutes.transactionDetail,
            builder: (context, state) => TransactionDetailScreen(
              bookingId: int.parse(state.pathParameters['bookingId']!),
            ),
          ),
        ],
      );
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            historyRepositoryProvider.overrideWithValue(history),
            historyCacheProvider.overrideWith((ref) async => HistoryCache()),
            currentUserProvider.overrideWithValue(
              UserModel(id: 'user-1', name: 'Test', email: 't@example.test'),
            ),
            bookingsRepositoryProvider.overrideWithValue(bookings),
          ],
          child: MaterialApp.router(routerConfig: router),
        ),
      );
      await tester.pumpAndSettle();
    }

    Map<String, dynamic> unpaidDetail(String status, String clientStatus) => {
      ...summaryJson(status: status, clientStatus: clientStatus),
      'payment': null,
      'receipt': null,
      'documents': <Object?>[],
    };

    testWidgets('a paid booking has no cancel button, only reschedule', (
      tester,
    ) async {
      history.onDetail = (_) async => detailJson();
      await pumpDetail(tester, CancelFakeRepository(unpaid: null));

      expect(find.text('Cancel booking'), findsNothing);
      expect(find.text('Reschedule Physical Examination'), findsOneWidget);
    });

    testWidgets('cancelling an unpaid booking shows it as Cancelled', (
      tester,
    ) async {
      var status = 'pending_payment';
      history.onDetail = (_) async =>
          unpaidDetail(status, status == 'cancelled' ? 'Cancelled' : 'Pending');
      final bookings = CancelFakeRepository(
        unpaid: _booking(),
        onCancel: (_) async {
          status = 'cancelled';
          return _booking(status: 'cancelled');
        },
      );
      await pumpDetail(tester, bookings);

      expect(find.text('Waiting for payment'), findsOneWidget);
      await tester.tap(find.text('Cancel booking'));
      await tester.pumpAndSettle();
      await tester.tap(
        find.descendant(
          of: find.byType(Dialog),
          matching: find.text('Cancel booking'),
        ),
      );
      await tester.pumpAndSettle();

      expect(bookings.cancelled, [98]);
      expect(find.text('Cancelled'), findsOneWidget);
      expect(find.text('Cancel booking'), findsNothing);
      // A cancelled booking cannot be rescheduled either.
      expect(find.textContaining('Reschedule'), findsNothing);
    });
  });
}
