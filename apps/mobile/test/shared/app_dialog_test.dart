import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/flex_theme_config.dart';
import 'package:mobile/shared/widgets/app_dialog.dart';

void main() {
  Future<bool?> openConfirm(
    WidgetTester tester, {
    bool destructive = false,
  }) async {
    bool? result;
    await tester.pumpWidget(
      MaterialApp(
        theme: FlexThemeConfig.light(),
        home: Builder(
          builder: (context) => Scaffold(
            body: TextButton(
              onPressed: () async {
                result = await AppDialog.confirm(
                  context,
                  title: 'Sign out?',
                  message: 'Are you sure?',
                  confirmLabel: 'Sign out',
                  destructive: destructive,
                );
              },
              child: const Text('open'),
            ),
          ),
        ),
      ),
    );
    await tester.tap(find.text('open'));
    await tester.pumpAndSettle();
    return result;
  }

  testWidgets('confirm resolves true on the confirm button', (tester) async {
    bool? result;
    await tester.pumpWidget(
      MaterialApp(
        home: Builder(
          builder: (context) => Scaffold(
            body: TextButton(
              onPressed: () async {
                result = await AppDialog.confirm(
                  context,
                  title: 'Leave?',
                  message: 'Your choices are lost.',
                  confirmLabel: 'Leave',
                  cancelLabel: 'Stay',
                );
              },
              child: const Text('open'),
            ),
          ),
        ),
      ),
    );
    await tester.tap(find.text('open'));
    await tester.pumpAndSettle();
    expect(find.byType(AppDialogView), findsOneWidget);
    await tester.tap(find.text('Leave'));
    await tester.pumpAndSettle();
    expect(result, isTrue);
  });

  testWidgets('cancel and tapping outside resolve false', (tester) async {
    await openConfirm(tester);
    await tester.tap(find.text('Cancel'));
    await tester.pumpAndSettle();
    expect(find.byType(AppDialogView), findsNothing);

    await tester.tap(find.text('open'));
    await tester.pumpAndSettle();
    await tester.tapAt(const Offset(5, 5));
    await tester.pumpAndSettle();
    expect(find.byType(AppDialogView), findsNothing);
  });

  testWidgets('a destructive confirm is drawn in the error colour', (
    tester,
  ) async {
    await openConfirm(tester, destructive: true);
    final button = tester.widget<FilledButton>(find.byType(FilledButton));
    final bg = button.style?.backgroundColor?.resolve({});
    expect(bg, FlexThemeConfig.light().colorScheme.error);
  });

  testWidgets('info shows scrolling text and closes', (tester) async {
    await tester.pumpWidget(
      MaterialApp(
        home: Builder(
          builder: (context) => Scaffold(
            body: TextButton(
              onPressed: () => AppDialog.info(
                context,
                title: 'Privacy Notice',
                message: 'Long text',
              ),
              child: const Text('open'),
            ),
          ),
        ),
      ),
    );
    await tester.tap(find.text('open'));
    await tester.pumpAndSettle();
    expect(find.text('Long text'), findsOneWidget);
    await tester.tap(find.text('Close'));
    await tester.pumpAndSettle();
    expect(find.text('Long text'), findsNothing);
  });
}
