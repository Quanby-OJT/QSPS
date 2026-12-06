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
import 'package:mobile/features/history/presentation/screens/documents_screen.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'fakes.dart';
import 'samples.dart';

final _user = UserModel(id: 'user-1', name: 'Test', email: 't@example.com');

late SharedPreferences prefs;

Future<void> pump(
  WidgetTester tester,
  FakeHistoryRepository repository, {
  List<DocumentArgs>? opened,
}) async {
  tester.view.physicalSize = const Size(800, 2000);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.resetPhysicalSize);
  addTearDown(tester.view.resetDevicePixelRatio);

  final router = GoRouter(
    initialLocation: AppRoutes.documents,
    routes: [
      GoRoute(
        path: AppRoutes.documents,
        builder: (context, state) => const DocumentsScreen(),
      ),
      GoRoute(
        path: AppRoutes.document,
        builder: (context, state) {
          opened?.add(state.extra as DocumentArgs);
          return const Scaffold(body: Text('DOCUMENT OPENED'));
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

void main() {
  late FakeHistoryRepository repository;

  setUp(() async {
    SharedPreferences.setMockInitialValues({});
    FlutterSecureStorage.setMockInitialValues({});
    prefs = await SharedPreferences.getInstance();
    repository = FakeHistoryRepository();
  });

  testWidgets('lists each document with its number, status and dates', (
    tester,
  ) async {
    repository.onDocuments = () async => {
      'documents': [
        documentJson(),
        {
          ...documentJson(id: 13),
          'documentType': 'sanitary-permit',
          'documentNumber': 'SP-MNL-000013',
          'status': 'revoked',
          'validUntil': null,
        },
      ],
    };
    await pump(tester, repository);

    expect(find.text('Medical certificate'), findsOneWidget);
    expect(find.text('PEC-MNL-000012'), findsOneWidget);
    expect(find.text('Valid'), findsOneWidget);
    expect(find.text('Valid until Friday, December 3, 2027'), findsOneWidget);
    expect(find.text('Sanitary permit'), findsOneWidget);
    expect(find.text('Revoked'), findsOneWidget);
    expect(find.text('Physical Examination · Manila'), findsNWidgets(2));
    expect(find.text('Booking QSPS-261202-R98T4S'), findsNWidgets(2));
    expect(find.text('Issued Thursday, December 3, 2026'), findsNWidgets(2));
  });

  testWidgets('tapping a document opens it', (tester) async {
    repository.onDocuments = () async => {
      'documents': [documentJson()],
    };
    final opened = <DocumentArgs>[];
    await pump(tester, repository, opened: opened);

    await tester.tap(find.text('PEC-MNL-000012'));
    await tester.pumpAndSettle();

    expect(find.text('DOCUMENT OPENED'), findsOneWidget);
    expect(opened.single.documentId, 12);
    expect(opened.single.documentNumber, 'PEC-MNL-000012');
  });

  testWidgets('a client with no documents is told where they appear', (
    tester,
  ) async {
    repository.onDocuments = () async => {'documents': <Object?>[]};
    await pump(tester, repository);

    expect(find.text('No documents yet'), findsOneWidget);
  });

  testWidgets('with no connection it shows the saved list, marked as such', (
    tester,
  ) async {
    await HistoryCache(now: () => DateTime.utc(2026, 12, 2, 1)).write(
      'user-1',
      HistoryCache.documentsKey,
      {
        'documents': [documentJson()],
      },
    );
    repository.onDocuments = () async => throw const HistoryNetworkFailure();
    await pump(tester, repository);

    expect(find.text('PEC-MNL-000012'), findsOneWidget);
    expect(
      find.textContaining('Showing your saved copy. Last updated'),
      findsOneWidget,
    );
    expect(find.textContaining('may be out of date'), findsOneWidget);
  });

  testWidgets('a failed load says so and can be tried again', (tester) async {
    var tries = 0;
    repository.onDocuments = () async {
      tries++;
      if (tries == 1) throw refusal('The server had a problem.', 400);
      return {
        'documents': [documentJson()],
      };
    };
    await pump(tester, repository);

    expect(find.text('The server had a problem.'), findsOneWidget);

    await tester.tap(find.text('Try again'));
    await tester.pumpAndSettle();

    expect(find.text('PEC-MNL-000012'), findsOneWidget);
    expect(tries, 2);
  });
}
