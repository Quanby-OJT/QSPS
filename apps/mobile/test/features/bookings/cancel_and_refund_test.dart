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
import 'package:mobile/features/bookings/data/booking_models.dart';
import 'package:mobile/features/bookings/data/bookings_repository.dart';
import 'package:mobile/features/bookings/presentation/providers/bookings_providers.dart';
import 'package:mobile/features/history/data/history_cache.dart';
import 'package:mobile/features/history/data/history_models.dart';
import 'package:mobile/features/history/presentation/providers/history_providers.dart';
import 'package:mobile/features/history/presentation/screens/transaction_detail_screen.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../history/fakes.dart';
import '../history/samples.dart';

/// RON-299: a bookings repository whose cancel-and-refund answer the test sets.
class RefundFakeRepository extends BookingsRepository {
  RefundFakeRepository({this.onCancelAndRefund}) : super(Dio());

  Future<int> Function(int bookingId, String? reason)? onCancelAndRefund;
  final List<(int, String?)> calls = [];

  @override
  Future<Booking?> unpaidBooking() async => null;

  @override
  Future<int> cancelAndRequestRefund(int bookingId, {String? reason}) {
    calls.add((bookingId, reason));
    return onCancelAndRefund!(bookingId, reason);
  }
}

Map<String, dynamic> _paidDetail({String availability = 'allowed'}) => {
  ...detailJson(),
  'documents': <Object?>[],
  'refund': null,
  'clientCancelRefund': {
    'availability': availability,
    'refundCentavos': 50000,
    'minHoursBefore': 24,
  },
};

Map<String, dynamic> _cancelledDetail({
  String refundStatus = 'requested',
  String? note,
}) => {
  ...summaryJson(status: 'cancelled', clientStatus: 'Cancelled'),
  'refundStatus': refundStatus,
  'payment': null,
  'receipt': null,
  'documents': <Object?>[],
  'refund': {
    'id': 7,
    'status': refundStatus,
    'amountCentavos': 50000,
    'decisionNote': note,
    'filedByYou': true,
  },
  'clientCancelRefund': null,
};

void main() {
  test('the endpoint is POST /bookings/{id}/cancel-and-refund', () {
    expect(
      BookingEndpoints.cancelAndRefund(41),
      endsWith('/bookings/41/cancel-and-refund'),
    );
  });

  test('the detail reads the refund and the cancel rule', () {
    final paid = BookingDetail.fromJson(_paidDetail());
    expect(paid.clientCancelRefund?.allowed, isTrue);
    expect(paid.clientCancelRefund?.refundCentavos, 50000);
    expect(paid.refund, isNull);

    final cancelled = BookingDetail.fromJson(_cancelledDetail());
    expect(cancelled.refund?.status, 'requested');
    expect(cancelled.summary.refundInProgress, isTrue);
    expect(cancelled.clientCancelRefund, isNull);

    // An older server sends neither field.
    final old = BookingDetail.fromJson(detailJson());
    expect(old.refund, isNull);
    expect(old.clientCancelRefund, isNull);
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
      RefundFakeRepository bookings,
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

    Finder dialogButton(String label) =>
        find.descendant(of: find.byType(Dialog), matching: find.text(label));

    testWidgets(
      'confirming shows the refund amount, sends the reason, then shows the '
      'refund in progress',
      (tester) async {
        var cancelled = false;
        history.onDetail = (_) async =>
            cancelled ? _cancelledDetail() : _paidDetail();
        final bookings = RefundFakeRepository(
          onCancelAndRefund: (_, _) async {
            cancelled = true;
            return 7;
          },
        );
        await pumpDetail(tester, bookings);

        await tester.tap(find.text('Cancel and request refund'));
        await tester.pumpAndSettle();
        expect(find.text('Cancel and request a refund?'), findsOneWidget);
        expect(find.textContaining('₱500.00'), findsWidgets);
        expect(
          find.textContaining('convenience fee is not refunded'),
          findsWidgets,
        );

        await tester.enterText(
          find.byKey(const ValueKey('cancel-refund-reason')),
          'Trip postponed',
        );
        await tester.tap(dialogButton('Cancel and request refund'));
        await tester.pumpAndSettle();

        expect(bookings.calls, [(98, 'Trip postponed')]);
        expect(find.text('Refund requested'), findsOneWidget);
        expect(find.text('Refund in progress'), findsOneWidget);
        expect(
          find.byKey(const ValueKey('booking-refund-status')),
          findsOneWidget,
        );
        expect(find.text('Cancel and request refund'), findsNothing);
      },
    );

    testWidgets('backing out of the dialog keeps the booking', (tester) async {
      history.onDetail = (_) async => _paidDetail();
      final bookings = RefundFakeRepository(
        onCancelAndRefund: (_, _) async => 7,
      );
      await pumpDetail(tester, bookings);

      await tester.tap(find.text('Cancel and request refund'));
      await tester.pumpAndSettle();
      await tester.tap(dialogButton('Keep booking'));
      await tester.pumpAndSettle();

      expect(bookings.calls, isEmpty);
      expect(find.text('Cancel and request refund'), findsOneWidget);
    });

    testWidgets('a refusal shows the server sentence', (tester) async {
      history.onDetail = (_) async => _paidDetail();
      final bookings = RefundFakeRepository(
        onCancelAndRefund: (_, _) async => throw refusal(
          'Bookings can be cancelled for a refund only up to 24 hours '
          'before the appointment. Please contact BOQ.',
          409,
        ),
      );
      await pumpDetail(tester, bookings);

      await tester.tap(find.text('Cancel and request refund'));
      await tester.pumpAndSettle();
      await tester.tap(dialogButton('Cancel and request refund'));
      await tester.pumpAndSettle();

      expect(find.textContaining('only up to 24 hours'), findsOneWidget);
    });

    testWidgets('inside the notice period it says to contact BOQ', (
      tester,
    ) async {
      history.onDetail = (_) async => _paidDetail(availability: 'contact_boq');
      await pumpDetail(tester, RefundFakeRepository());

      expect(find.text('Cancel and request refund'), findsNothing);
      expect(
        find.byKey(const ValueKey('cancel-refund-contact-boq')),
        findsOneWidget,
      );
    });

    testWidgets('a rejected refund shows the reason', (tester) async {
      history.onDetail = (_) async =>
          _cancelledDetail(refundStatus: 'rejected', note: 'Outside policy');
      await pumpDetail(tester, RefundFakeRepository());

      expect(find.text('Refund in progress'), findsNothing);
      expect(
        find.text('Refund request not approved: Outside policy'),
        findsOneWidget,
      );
    });
  });
}
