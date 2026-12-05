import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/app_colors.dart';
import 'package:mobile/core/theme/flex_theme_config.dart';
import 'package:mobile/shared/widgets/app_toast.dart';

/// A screen with a bottom navigation bar and a button that shows a toast.
Widget _host({
  required void Function(BuildContext context) onShow,
  ThemeData? theme,
}) {
  return MaterialApp(
    theme: theme ?? FlexThemeConfig.light(),
    scaffoldMessengerKey: AppToast.messengerKey,
    home: Scaffold(
      body: Builder(
        builder: (context) => Center(
          child: ElevatedButton(
            onPressed: () => onShow(context),
            child: const Text('show'),
          ),
        ),
      ),
      bottomNavigationBar: NavigationBar(
        key: const ValueKey('nav'),
        destinations: const [
          NavigationDestination(icon: Icon(Icons.home), label: 'Home'),
          NavigationDestination(icon: Icon(Icons.settings), label: 'Settings'),
        ],
      ),
    ),
  );
}

Future<void> _show(WidgetTester tester, void Function(BuildContext) f) async {
  await tester.pumpWidget(_host(onShow: f));
  await tester.tap(find.text('show'));
  await tester.pump(); // start the entrance
  await tester.pump(const Duration(milliseconds: 750)); // finish it
}

void main() {
  // RON-269 AC5: one widget test per toast variant.
  final variants = <AppToastType, StatusTone>{
    AppToastType.success: StatusTone.good,
    AppToastType.error: StatusTone.bad,
    AppToastType.warning: StatusTone.waiting,
    AppToastType.info: StatusTone.info,
  };

  for (final entry in variants.entries) {
    final type = entry.key;
    testWidgets('${type.name} toast uses its theme tokens', (tester) async {
      await _show(
        tester,
        (context) => AppToast.show(
          context,
          title: 'Title ${type.name}',
          message: 'Message ${type.name}',
          type: type,
        ),
      );

      expect(find.text('Title ${type.name}'), findsOneWidget);
      expect(find.text('Message ${type.name}'), findsOneWidget);
      expect(find.byIcon(AppToastContent.iconFor(type)), findsOneWidget);

      final card = tester.widget<Material>(
        find
            .descendant(
              of: find.byType(AppToastContent),
              matching: find.byType(Material),
            )
            .first,
      );
      final tone = AppColors.light.tone(entry.value);
      expect(card.color, tone.background);
      final text = tester.widget<Text>(find.text('Message ${type.name}'));
      expect(text.style?.color, tone.foreground);

      // Floating, so it sits above the bottom navigation bar.
      final toastBottom = tester.getBottomLeft(find.byType(AppToastContent)).dy;
      final navTop = tester.getTopLeft(find.byKey(const ValueKey('nav'))).dy;
      expect(toastBottom, lessThanOrEqualTo(navTop));
    });
  }

  testWidgets('success auto-dismisses after the short duration', (
    tester,
  ) async {
    await _show(tester, (context) => AppToast.success(context, 'Saved'));
    expect(find.text('Saved'), findsOneWidget);
    await tester.pump(AppToast.shortDuration);
    await tester.pumpAndSettle();
    expect(find.text('Saved'), findsNothing);
  });

  testWidgets('an error stays longer than a success, then leaves', (
    tester,
  ) async {
    expect(AppToast.errorDuration, greaterThan(AppToast.shortDuration));
    await _show(tester, (context) => AppToast.error(context, 'Failed'));
    await tester.pump(AppToast.shortDuration);
    await tester.pump(const Duration(milliseconds: 500));
    expect(find.text('Failed'), findsOneWidget);
    await tester.pump(AppToast.errorDuration);
    await tester.pumpAndSettle();
    expect(find.text('Failed'), findsNothing);
  });

  testWidgets('the close button dismisses a toast', (tester) async {
    await _show(tester, (context) => AppToast.error(context, 'Failed'));
    await tester.tap(find.byTooltip('Dismiss'));
    await tester.pumpAndSettle();
    expect(find.text('Failed'), findsNothing);
  });

  testWidgets('an action runs and closes the toast', (tester) async {
    var tapped = 0;
    await _show(
      tester,
      (context) => AppToast.show(
        context,
        message: 'Notifications are off',
        type: AppToastType.warning,
        actionLabel: 'Open settings',
        onAction: () => tapped++,
      ),
    );
    await tester.tap(find.text('Open settings'));
    await tester.pumpAndSettle();
    expect(tapped, 1);
    expect(find.text('Notifications are off'), findsNothing);
  });

  testWidgets('without a context the toast shows through the app messenger', (
    tester,
  ) async {
    await _show(tester, (_) => AppToast.success(null, 'Signed out'));
    expect(find.text('Signed out'), findsOneWidget);
  });

  testWidgets('errorFrom never shows the raw exception', (tester) async {
    await _show(
      tester,
      (context) => AppToast.errorFrom(
        context,
        Exception('SocketException: http://10.0.2.2:3000 refused'),
      ),
    );
    expect(find.textContaining('10.0.2.2'), findsNothing);
    expect(find.textContaining('Exception'), findsNothing);
    expect(
      find.text('Something went wrong. Please try again.'),
      findsOneWidget,
    );
  });

  testWidgets('a new toast replaces the one on screen', (tester) async {
    await tester.pumpWidget(
      _host(
        onShow: (context) {
          AppToast.info(context, 'First');
          AppToast.info(context, 'Second');
        },
      ),
    );
    await tester.tap(find.text('show'));
    await tester.pumpAndSettle();
    expect(find.text('First'), findsNothing);
    expect(find.text('Second'), findsOneWidget);
  });

  testWidgets('dark theme toasts use the dark tokens', (tester) async {
    await tester.pumpWidget(
      _host(
        theme: FlexThemeConfig.dark(),
        onShow: (context) => AppToast.success(context, 'Dark'),
      ),
    );
    await tester.tap(find.text('show'));
    await tester.pumpAndSettle();
    final text = tester.widget<Text>(find.text('Dark'));
    expect(text.style?.color, AppColors.dark.onSuccessContainer);
  });
}
