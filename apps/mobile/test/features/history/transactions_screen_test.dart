import 'dart:async';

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
import 'package:mobile/features/history/presentation/screens/transactions_screen.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'fakes.dart';
import 'samples.dart';

final _user = UserModel(id: 'user-1', name: 'Test', email: 't@example.com');

late SharedPreferences prefs;

Future<void> pump(
  WidgetTester tester,
  FakeHistoryRepository repository, {
  List<String>? opened,
}) async {
  tester.view.physicalSize = const Size(800, 2000);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.resetPhysicalSize);
  addTearDown(tester.view.resetDevicePixelRatio);

  final router = GoRouter(
    initialLocation: AppRoutes.transactions,
    routes: [
      GoRoute(
        path: AppRoutes.transactions,
        builder: (context, state) => const TransactionsScreen(),
      ),
      GoRoute(
        path: AppRoutes.transactionDetail,
        builder: (context, state) {
          opened?.add(state.pathParameters['bookingId']!);
          return const Scaffold(body: Text('DETAIL OPENED'));
        },
      ),
      GoRoute(
        path: AppRoutes.book,
        builder: (context, state) => const Scaffold(body: Text('WIZARD')),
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

void main() {
  late FakeHistoryRepository repository;

  setUp(() async {
    SharedPreferences.setMockInitialValues({});
    FlutterSecureStorage.setMockInitialValues({});
    prefs = await SharedPreferences.getInstance();
    repository = FakeHistoryRepository();
  });

  testWidgets(
    'lists each booking with its Reference Number, status and total',
    (tester) async {
      repository.onBookings = () async => {
        'bookings': [
          summaryJson(),
          summaryJson(
            id: 99,
            reference: 'QSPS-261201-ABCDEF',
            status: 'pending_payment',
            clientStatus: 'Pending',
          ),
          summaryJson(
            id: 100,
            reference: 'QSPS-261130-ZZZZZZ',
            status: 'cancelled',
            clientStatus: 'Cancelled',
          ),
        ],
      };
      await pump(tester, repository);

      expect(find.text('QSPS-261202-R98T4S'), findsOneWidget);
      expect(find.text('Paid'), findsOneWidget);
      expect(find.text('QSPS-261201-ABCDEF'), findsOneWidget);
      expect(find.text('Waiting for payment'), findsOneWidget);
      expect(find.text('Cancelled'), findsOneWidget);
      expect(find.text('Physical Examination'), findsNWidgets(3));
      expect(
        find.textContaining('Manila · Thursday, December 3, 2026'),
        findsNWidgets(3),
      );
      expect(find.text('₱515.00'), findsNWidgets(3));
      expect(find.textContaining('saved copy'), findsNothing);
    },
  );

  testWidgets('says how many more Services a booking has', (tester) async {
    final json = summaryJson();
    (json['items'] as List).add(itemJson(id: 2));
    (json['items'] as List).add(itemJson(id: 3));
    repository.onBookings = () async => {
      'bookings': [json],
    };
    await pump(tester, repository);

    expect(find.text('Physical Examination + 2 more'), findsOneWidget);
  });

  testWidgets('marks a booking from the previous system', (tester) async {
    repository.onBookings = () async => {
      'bookings': [
        {...summaryJson(reference: 'BOQ-2019-000123'), 'source': 'legacy'},
      ],
    };
    await pump(tester, repository);

    expect(find.text('BOQ-2019-000123'), findsOneWidget);
    expect(find.text('From the previous system'), findsOneWidget);
  });

  testWidgets('tapping a booking opens it', (tester) async {
    repository.onBookings = () async => {
      'bookings': [summaryJson(id: 98)],
    };
    final opened = <String>[];
    await pump(tester, repository, opened: opened);

    await tester.tap(find.text('QSPS-261202-R98T4S'));
    await tester.pumpAndSettle();

    expect(find.text('DETAIL OPENED'), findsOneWidget);
    expect(opened, ['98']);
  });

  testWidgets('a client with no bookings is invited to book', (tester) async {
    repository.onBookings = () async => {'bookings': <Object?>[]};
    await pump(tester, repository);

    expect(find.text('No bookings yet'), findsOneWidget);

    await tester.tap(find.text('Book a service'));
    await tester.pumpAndSettle();
    expect(find.text('WIZARD'), findsOneWidget);
  });

  testWidgets('with no connection it shows the saved copy, marked as such', (
    tester,
  ) async {
    await HistoryCache(now: () => DateTime.utc(2026, 12, 2, 1)).write(
      'user-1',
      HistoryCache.bookingsKey,
      {
        'bookings': [summaryJson()],
      },
    );
    repository.onBookings = () async => throw const HistoryNetworkFailure();
    await pump(tester, repository);

    expect(find.text('QSPS-261202-R98T4S'), findsOneWidget);
    expect(
      find.textContaining('Showing your saved copy. Last updated'),
      findsOneWidget,
    );
    expect(find.textContaining('may be out of date'), findsOneWidget);
  });

  testWidgets('with no connection and nothing saved it says so and retries', (
    tester,
  ) async {
    var tries = 0;
    repository.onBookings = () async {
      tries++;
      if (tries == 1) throw const HistoryNetworkFailure();
      return {
        'bookings': [summaryJson()],
      };
    };
    await pump(tester, repository);

    expect(find.text('Something went wrong while loading.'), findsOneWidget);
    expect(
      find.text('There is no connection. Check your internet and try again.'),
      findsOneWidget,
    );

    await tester.tap(find.text('Try again'));
    await tester.pumpAndSettle();

    expect(find.text('QSPS-261202-R98T4S'), findsOneWidget);
    expect(tries, 2);
  });

  testWidgets('pulling down asks the server again', (tester) async {
    repository.onBookings = () async => {
      'bookings': [summaryJson()],
    };
    await pump(tester, repository);
    expect(repository.bookingsFetches, 1);

    // The same thing a pull down does, without depending on how far a
    // simulated finger travels.
    unawaited(
      tester.state<RefreshIndicatorState>(find.byType(RefreshIndicator)).show(),
    );
    await tester.pumpAndSettle();

    expect(repository.bookingsFetches, 2);
    expect(find.text('QSPS-261202-R98T4S'), findsOneWidget);
  });
}
