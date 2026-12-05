import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/navigation/app_router.dart';
import 'package:mobile/features/verification/presentation/providers/verification_providers.dart';
import 'package:mobile/features/verification/presentation/screens/scanner_screen.dart';
import 'package:mobile/features/verification/presentation/screens/verification_screen.dart';
import 'package:mobile/features/verification/presentation/widgets/scanner_types.dart';

/// A camera stand-in: buttons that read a code or report a problem.
class StubCamera {
  ScannerProblem? problem;
  bool? lastPaused;
  int retries = 0;
  int builds = 0;

  Widget build({
    required bool paused,
    required ValueChanged<String> onCode,
    required Widget Function(ScannerProblem problem, VoidCallback retry)
    problemBuilder,
  }) {
    builds++;
    lastPaused = paused;
    final problem = this.problem;
    if (problem != null) {
      return problemBuilder(problem, () => retries++);
    }
    return Column(
      mainAxisAlignment: MainAxisAlignment.start,
      children: [
        TextButton(
          onPressed: () =>
              onCode(' https://x.test/verify/AbCdEfGhIjKlMnOpQrStUv '),
          child: const Text('READ CODE'),
        ),
        TextButton(
          onPressed: () => onCode('   '),
          child: const Text('READ BLANK'),
        ),
      ],
    );
  }
}

/// The scanner's clock, moved on by hand.
DateTime clock = DateTime(2026, 12, 2, 9);

Future<List<VerificationArgs>> pump(
  WidgetTester tester,
  StubCamera camera,
) async {
  clock = DateTime(2026, 12, 2, 9);
  tester.view.physicalSize = const Size(800, 2000);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.resetPhysicalSize);
  addTearDown(tester.view.resetDevicePixelRatio);

  final opened = <VerificationArgs>[];
  final router = GoRouter(
    initialLocation: AppRoutes.scan,
    routes: [
      GoRoute(
        path: AppRoutes.scan,
        builder: (context, state) => const ScannerScreen(),
      ),
      GoRoute(
        path: AppRoutes.verification,
        builder: (context, state) {
          opened.add(state.extra as VerificationArgs);
          return Scaffold(
            body: TextButton(
              onPressed: () => context.pop(),
              child: const Text('RESULT SCREEN'),
            ),
          );
        },
      ),
      GoRoute(
        path: AppRoutes.verifyByNumber,
        builder: (context, state) => Scaffold(
          body: TextButton(
            onPressed: () => context.pop(),
            child: const Text('TYPE SCREEN'),
          ),
        ),
      ),
    ],
  );

  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        scannerViewBuilderProvider.overrideWithValue(camera.build),
        scannerClockProvider.overrideWithValue(() => clock),
      ],
      child: MaterialApp.router(routerConfig: router),
    ),
  );
  await tester.pumpAndSettle();
  return opened;
}

void main() {
  testWidgets('a scanned code opens its result', (tester) async {
    final camera = StubCamera();
    final opened = await pump(tester, camera);

    await tester.tap(find.text('READ CODE'));
    await tester.pumpAndSettle();

    expect(find.text('RESULT SCREEN'), findsOneWidget);
    expect(opened, hasLength(1));
    expect(
      opened.single.request,
      scannedRequest('https://x.test/verify/AbCdEfGhIjKlMnOpQrStUv'),
    );
  });

  testWidgets('an empty read is ignored', (tester) async {
    final camera = StubCamera();
    final opened = await pump(tester, camera);

    await tester.tap(find.text('READ BLANK'));
    await tester.pumpAndSettle();

    expect(find.text('RESULT SCREEN'), findsNothing);
    expect(opened, isEmpty);
  });

  testWidgets('the camera is paused while a result is shown', (tester) async {
    final camera = StubCamera();
    await pump(tester, camera);
    expect(camera.lastPaused, isFalse);

    await tester.tap(find.text('READ CODE'));
    await tester.pump();
    expect(camera.lastPaused, isTrue);

    await tester.pumpAndSettle();
    await tester.tap(find.text('RESULT SCREEN'));
    await tester.pumpAndSettle();
    expect(camera.lastPaused, isFalse);
  });

  testWidgets(
    'the code still in front of the camera does not reopen the result',
    (tester) async {
      final camera = StubCamera();
      final opened = await pump(tester, camera);

      await tester.tap(find.text('READ CODE'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('RESULT SCREEN'));
      await tester.pumpAndSettle();

      // The camera sees the same code again straight away.
      await tester.tap(find.text('READ CODE'));
      await tester.pumpAndSettle();
      expect(opened, hasLength(1));
      expect(find.text('RESULT SCREEN'), findsNothing);

      // After the pause it reads codes again.
      clock = clock.add(
        ScannerScreen.cooldown + const Duration(milliseconds: 100),
      );
      await tester.tap(find.text('READ CODE'));
      await tester.pumpAndSettle();
      expect(opened, hasLength(2));
    },
  );

  testWidgets('without camera permission it explains and offers to type', (
    tester,
  ) async {
    final camera = StubCamera()..problem = ScannerProblem.permissionDenied;
    await pump(tester, camera);

    expect(find.text('Camera access is off'), findsOneWidget);
    expect(find.textContaining('allow camera access'), findsOneWidget);

    await tester.tap(find.text('Try again'));
    expect(camera.retries, 1);

    await tester.tap(find.text('Type the code instead'));
    await tester.pumpAndSettle();
    expect(find.text('TYPE SCREEN'), findsOneWidget);
  });

  testWidgets('the scan frame is shown while the camera works', (tester) async {
    await pump(tester, StubCamera());

    expect(
      find.text(
        'Point the camera at the QR code on the document or e-Receipt.',
      ),
      findsOneWidget,
    );
  });

  testWidgets('the scan frame is hidden when the camera cannot be used', (
    tester,
  ) async {
    await pump(tester, StubCamera()..problem = ScannerProblem.permissionDenied);

    expect(find.text('Camera access is off'), findsOneWidget);
    expect(
      find.text(
        'Point the camera at the QR code on the document or e-Receipt.',
      ),
      findsNothing,
    );
  });

  testWidgets('a phone that cannot scan offers only typing', (tester) async {
    final camera = StubCamera()..problem = ScannerProblem.unsupported;
    await pump(tester, camera);

    expect(find.text('This phone cannot scan QR codes'), findsOneWidget);
    expect(find.text('Try again'), findsNothing);
    expect(find.text('Type the code instead'), findsOneWidget);
  });

  testWidgets('a camera that will not start can be tried again', (
    tester,
  ) async {
    final camera = StubCamera()..problem = ScannerProblem.other;
    await pump(tester, camera);

    expect(find.text('The camera could not start'), findsOneWidget);
    await tester.tap(find.text('Try again'));
    expect(camera.retries, 1);
  });

  testWidgets('the keyboard button in the bar opens the typed check', (
    tester,
  ) async {
    final camera = StubCamera();
    await pump(tester, camera);

    await tester.tap(find.byTooltip('Type the code instead'));
    await tester.pumpAndSettle();

    expect(find.text('TYPE SCREEN'), findsOneWidget);
  });
}
