import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/navigation/app_router.dart';
import 'package:mobile/features/verification/presentation/providers/verification_providers.dart';
import 'package:mobile/features/verification/presentation/screens/verification_screen.dart';
import 'package:mobile/features/verification/presentation/screens/verify_by_number_screen.dart';

Future<List<VerificationArgs>> pump(WidgetTester tester) async {
  tester.view.physicalSize = const Size(800, 2000);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.resetPhysicalSize);
  addTearDown(tester.view.resetDevicePixelRatio);

  final opened = <VerificationArgs>[];
  final router = GoRouter(
    initialLocation: AppRoutes.verifyByNumber,
    routes: [
      GoRoute(
        path: AppRoutes.verifyByNumber,
        builder: (context, state) => const VerifyByNumberScreen(),
      ),
      GoRoute(
        path: AppRoutes.verification,
        builder: (context, state) {
          opened.add(state.extra as VerificationArgs);
          return const Scaffold(body: Text('RESULT SCREEN'));
        },
      ),
    ],
  );
  await tester.pumpWidget(MaterialApp.router(routerConfig: router));
  await tester.pumpAndSettle();
  return opened;
}

Future<void> fill(
  WidgetTester tester, {
  String number = '',
  String code = '',
}) async {
  await tester.enterText(
    find.widgetWithText(TextFormField, 'Document number'),
    number,
  );
  await tester.enterText(
    find.widgetWithText(TextFormField, 'Verification code'),
    code,
  );
}

void main() {
  testWidgets('checks the number and code it was given', (tester) async {
    final opened = await pump(tester);

    await fill(tester, number: ' PEC-MNL-000012 ', code: 'QrStUv12');
    await tester.tap(find.text('Check document'));
    await tester.pumpAndSettle();

    expect(find.text('RESULT SCREEN'), findsOneWidget);
    expect(
      opened.single.request,
      typedRequest(documentNumber: 'PEC-MNL-000012', code: 'QrStUv12'),
    );
  });

  testWidgets('asks for the document number', (tester) async {
    final opened = await pump(tester);

    await fill(tester, code: 'QrStUv12');
    await tester.tap(find.text('Check document'));
    await tester.pumpAndSettle();

    expect(find.text('Enter the document number.'), findsOneWidget);
    expect(opened, isEmpty);
  });

  testWidgets('asks for a code of exactly 8 characters', (tester) async {
    final opened = await pump(tester);

    await fill(tester, number: 'PEC-MNL-000012', code: 'short');
    await tester.tap(find.text('Check document'));
    await tester.pumpAndSettle();

    expect(find.text('The code has 8 letters or digits.'), findsOneWidget);
    expect(opened, isEmpty);
  });

  testWidgets('stops a number that is not in the printed format', (
    tester,
  ) async {
    final opened = await pump(tester);

    await fill(tester, number: 'PEC/MNL 12', code: 'QrStUv12');
    await tester.tap(find.text('Check document'));
    await tester.pumpAndSettle();

    expect(
      find.text('Enter the number as printed, like ICV-MNL-2026-000010.'),
      findsOneWidget,
    );
    expect(opened, isEmpty);
  });

  testWidgets('sends a lowercase number in capitals', (tester) async {
    final opened = await pump(tester);

    await fill(tester, number: 'pec-mnl-000012', code: 'QrStUv12');
    await tester.tap(find.text('Check document'));
    await tester.pumpAndSettle();

    expect(
      opened.single.request,
      typedRequest(documentNumber: 'PEC-MNL-000012', code: 'QrStUv12'),
    );
  });

  test('turns look-alike dashes into a plain dash', () {
    expect(
      VerifyByNumberScreen.cleanNumber(' icv\u2011mnl\u20132026\u2014000010 '),
      'ICV-MNL-2026-000010',
    );
  });
}
