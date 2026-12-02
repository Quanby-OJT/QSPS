import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/bookings/data/booking_failures.dart';
import 'package:mobile/features/history/data/history_failures.dart';
import 'package:mobile/features/history/presentation/providers/history_providers.dart';
import 'package:mobile/features/history/presentation/screens/document_screen.dart';
import 'package:mobile/features/payments/data/payment_models.dart';

import 'fakes.dart';

const args = DocumentArgs(documentId: 12, documentNumber: 'PEC-MNL-000012');

ReceiptFile pdfOf() => ReceiptFile(
  fileName: 'PEC-MNL-000012.pdf',
  bytes: Uint8List.fromList('%PDF-1.4 test'.codeUnits),
);

Future<void> pump(
  WidgetTester tester,
  FakeHistoryRepository repository, {
  DocumentSaver? saver,
}) async {
  tester.view.physicalSize = const Size(800, 2000);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.resetPhysicalSize);
  addTearDown(tester.view.resetDevicePixelRatio);

  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        historyRepositoryProvider.overrideWithValue(repository),
        // The real viewer needs the phone's PDF libraries.
        documentViewBuilderProvider.overrideWithValue(
          (file) => Text('PDF on screen: ${file.bytes.length} bytes'),
        ),
        if (saver != null) documentSaverProvider.overrideWithValue(saver),
      ],
      child: const MaterialApp(home: DocumentScreen(args: args)),
    ),
  );
  await tester.pumpAndSettle();
}

void main() {
  late FakeHistoryRepository repository;

  setUp(() => repository = FakeHistoryRepository());

  testWidgets('fetches the document\'s PDF and shows it', (tester) async {
    repository.onDocumentPdf = (id, number) async {
      expect(id, 12);
      expect(number, 'PEC-MNL-000012');
      return pdfOf();
    };
    await pump(tester, repository);

    expect(repository.pdfFetches, 1);
    expect(find.text('PEC-MNL-000012'), findsOneWidget);
    expect(find.textContaining('PDF on screen'), findsOneWidget);
    expect(find.text('Save as PDF'), findsOneWidget);
  });

  testWidgets('Save as PDF hands the file to the save dialog', (tester) async {
    repository.onDocumentPdf = (_, _) async => pdfOf();
    final saved = <ReceiptFile>[];
    await pump(
      tester,
      repository,
      saver: (file) async {
        saved.add(file);
        return '/storage/emulated/0/Download/${file.fileName}';
      },
    );

    await tester.tap(find.text('Save as PDF'));
    await tester.pump();
    await tester.pumpAndSettle();

    expect(saved, hasLength(1));
    expect(saved.single.fileName, 'PEC-MNL-000012.pdf');
    expect(saved.single.bytes, pdfOf().bytes);
    // It does not fetch the document a second time.
    expect(repository.pdfFetches, 1);
  });

  testWidgets('closing the save dialog is not an error', (tester) async {
    repository.onDocumentPdf = (_, _) async => pdfOf();
    var asked = 0;
    await pump(
      tester,
      repository,
      saver: (_) async {
        asked++;
        return null;
      },
    );

    await tester.tap(find.text('Save as PDF'));
    await tester.pumpAndSettle();

    expect(asked, 1);
    expect(find.text('Could not save'), findsNothing);
    expect(find.text('Save as PDF'), findsOneWidget);
  });

  testWidgets('a save that fails says so', (tester) async {
    repository.onDocumentPdf = (_, _) async => pdfOf();
    await pump(
      tester,
      repository,
      saver: (_) async => throw StateError('disk full'),
    );

    await tester.tap(find.text('Save as PDF'));
    await tester.pumpAndSettle();

    expect(find.text('Could not save'), findsOneWidget);
    // Still there to try again.
    expect(find.text('Save as PDF'), findsOneWidget);
  });

  testWidgets('a document that is not the client\'s says it is not available', (
    tester,
  ) async {
    var saves = 0;
    repository.onDocumentPdf = (_, _) async =>
        throw refusal('This document is not available.', 404);
    await pump(
      tester,
      repository,
      saver: (_) async {
        saves++;
        return 'saved';
      },
    );

    expect(find.text('This document is not available.'), findsOneWidget);
    expect(find.textContaining('PDF on screen'), findsNothing);

    // Nothing to save when nothing loaded.
    await tester.tap(find.text('Save as PDF'), warnIfMissed: false);
    await tester.pump();
    expect(saves, 0);
  });

  testWidgets('with no connection it says so and can be retried', (
    tester,
  ) async {
    var tries = 0;
    repository.onDocumentPdf = (_, _) async {
      tries++;
      if (tries == 1) throw const HistoryNetworkFailure();
      return pdfOf();
    };
    await pump(tester, repository);

    expect(
      find.text('There is no connection. Check your internet and try again.'),
      findsOneWidget,
    );

    await tester.tap(find.text('Try again'));
    await tester.pumpAndSettle();

    expect(find.textContaining('PDF on screen'), findsOneWidget);
    expect(tries, 2);
  });

  testWidgets('an answer the app cannot use says so', (tester) async {
    repository.onDocumentPdf = (_, _) async =>
        throw const BookingFailure(kUnexpectedAnswerMessage);
    await pump(tester, repository);

    expect(find.text(kUnexpectedAnswerMessage), findsOneWidget);
  });
}
