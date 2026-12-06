import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/navigation/app_router.dart';
import 'package:mobile/core/theme/flex_theme_config.dart';
import 'package:mobile/features/auth/data/models/user_model.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/history/data/history_cache.dart';
import 'package:mobile/features/history/data/history_failures.dart';
import 'package:mobile/features/history/presentation/providers/history_providers.dart';
import 'package:mobile/features/history/presentation/screens/documents_screen.dart';
import 'package:mobile/features/history/presentation/screens/transactions_screen.dart';
import 'package:mobile/shared/widgets/app_states.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'fakes.dart';
import 'samples.dart';

/// The loading, empty and error states of Transactions and
/// Documents, in the light and dark BOQ themes.
final _user = UserModel(id: 'user-1', name: 'Test', email: 't@example.com');

late SharedPreferences prefs;

Future<void> _pump(
  WidgetTester tester,
  FakeHistoryRepository repository, {
  required String start,
  ThemeData? theme,
  bool settle = true,
}) async {
  tester.view.physicalSize = const Size(800, 2000);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);

  final router = GoRouter(
    initialLocation: start,
    routes: [
      GoRoute(
        path: AppRoutes.transactions,
        builder: (context, state) => const TransactionsScreen(),
      ),
      GoRoute(
        path: AppRoutes.documents,
        builder: (context, state) => const DocumentsScreen(),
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
      child: MaterialApp.router(
        theme: theme ?? FlexThemeConfig.light(),
        routerConfig: router,
      ),
    ),
  );
  if (settle) {
    await tester.pumpAndSettle();
  } else {
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 100));
  }
}

void main() {
  late FakeHistoryRepository repository;

  setUp(() async {
    SharedPreferences.setMockInitialValues({});
    FlutterSecureStorage.setMockInitialValues({});
    prefs = await SharedPreferences.getInstance();
    repository = FakeHistoryRepository();
  });

  for (final (name, theme) in [
    ('light', FlexThemeConfig.light()),
    ('dark', FlexThemeConfig.dark()),
  ]) {
    group('Transactions ($name)', () {
      testWidgets('loading shows card skeletons, not a spinner', (
        tester,
      ) async {
        final never = Completer<Object?>();
        repository.onBookings = () => never.future;
        await _pump(
          tester,
          repository,
          start: AppRoutes.transactions,
          theme: theme,
          settle: false,
        );

        expect(find.byType(AppSkeletonList), findsOneWidget);
        expect(find.byType(SkeletonCard), findsWidgets);
        expect(find.byType(CircularProgressIndicator), findsNothing);
        expect(find.bySemanticsLabel('Loading your bookings'), findsOneWidget);
      });

      testWidgets('empty offers to book a service', (tester) async {
        repository.onBookings = () async => {'bookings': <Object?>[]};
        await _pump(
          tester,
          repository,
          start: AppRoutes.transactions,
          theme: theme,
        );

        expect(find.byType(EmptyState), findsOneWidget);
        expect(find.text('No bookings yet'), findsOneWidget);
        await tester.tap(find.text('Book a service'));
        await tester.pumpAndSettle();
        expect(find.text('WIZARD'), findsOneWidget);
      });

      testWidgets('error says why and Try again reloads', (tester) async {
        var tries = 0;
        repository.onBookings = () async {
          tries++;
          if (tries == 1) throw const HistoryNetworkFailure();
          return {
            'bookings': [summaryJson()],
          };
        };
        await _pump(
          tester,
          repository,
          start: AppRoutes.transactions,
          theme: theme,
        );

        expect(find.byType(ErrorState), findsOneWidget);
        expect(
          find.text(
            'There is no connection. Check your internet and try again.',
          ),
          findsOneWidget,
        );
        await tester.tap(find.text('Try again'));
        await tester.pumpAndSettle();
        expect(find.byType(ErrorState), findsNothing);
        expect(tries, 2);
      });
    });

    group('Documents ($name)', () {
      testWidgets('loading shows card skeletons, not a spinner', (
        tester,
      ) async {
        final never = Completer<Object?>();
        repository.onDocuments = () => never.future;
        await _pump(
          tester,
          repository,
          start: AppRoutes.documents,
          theme: theme,
          settle: false,
        );

        expect(find.byType(AppSkeletonList), findsOneWidget);
        expect(find.byType(SkeletonCard), findsWidgets);
        expect(find.byType(CircularProgressIndicator), findsNothing);
        expect(find.bySemanticsLabel('Loading your documents'), findsOneWidget);
      });

      testWidgets('empty has an action', (tester) async {
        repository.onDocuments = () async => {'documents': <Object?>[]};
        await _pump(
          tester,
          repository,
          start: AppRoutes.documents,
          theme: theme,
        );

        expect(find.byType(EmptyState), findsOneWidget);
        expect(find.text('No documents yet'), findsOneWidget);
        expect(find.text('View my bookings'), findsOneWidget);

        final before = repository.documentsFetches;
        await tester.tap(find.text('Check again'));
        await tester.pumpAndSettle();
        expect(repository.documentsFetches, before + 1);
      });

      testWidgets('error says why and Try again reloads', (tester) async {
        var tries = 0;
        repository.onDocuments = () async {
          tries++;
          if (tries == 1) throw const HistoryNetworkFailure();
          return {
            'documents': [documentJson()],
          };
        };
        await _pump(
          tester,
          repository,
          start: AppRoutes.documents,
          theme: theme,
        );

        expect(find.byType(ErrorState), findsOneWidget);
        await tester.tap(find.text('Try again'));
        await tester.pumpAndSettle();
        expect(find.byType(ErrorState), findsNothing);
        expect(tries, 2);
      });
    });
  }
}
