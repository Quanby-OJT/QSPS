import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/flex_theme_config.dart';
import 'package:mobile/shared/widgets/app_states.dart';

Widget _wrap(Widget child, {ThemeData? theme, bool still = false}) {
  return MaterialApp(
    theme: theme ?? FlexThemeConfig.light(),
    home: MediaQuery(
      data: MediaQueryData(disableAnimations: still),
      child: Scaffold(body: child),
    ),
  );
}

void main() {
  testWidgets('a skeleton list is announced and hides its blocks', (
    tester,
  ) async {
    await tester.pumpWidget(
      _wrap(const AppSkeletonList(semanticLabel: 'Loading your bookings')),
    );
    await tester.pump(const Duration(milliseconds: 300));
    expect(find.bySemanticsLabel('Loading your bookings'), findsOneWidget);
    expect(find.byType(SkeletonCard), findsNWidgets(4));
  });

  testWidgets('skeletons stand still when animations are off', (tester) async {
    await tester.pumpWidget(_wrap(const AppSkeleton(width: 40), still: true));
    // Would time out if the pulse kept running.
    await tester.pumpAndSettle();
    expect(find.byType(AppSkeleton), findsOneWidget);
  });

  testWidgets('empty state runs both actions', (tester) async {
    var primary = 0;
    var secondary = 0;
    await tester.pumpWidget(
      _wrap(
        EmptyState(
          icon: Icons.inbox_outlined,
          title: 'Nothing here',
          message: 'Come back later.',
          actionLabel: 'Book',
          onAction: () => primary++,
          secondaryActionLabel: 'Check again',
          onSecondaryAction: () => secondary++,
        ),
      ),
    );
    await tester.tap(find.text('Book'));
    await tester.tap(find.text('Check again'));
    expect((primary, secondary), (1, 1));
  });

  for (final compact in [false, true]) {
    testWidgets('error state (compact: $compact) retries', (tester) async {
      var retries = 0;
      await tester.pumpWidget(
        _wrap(
          ErrorState(
            message: 'There is no connection.',
            onRetry: () => retries++,
            compact: compact,
          ),
          theme: FlexThemeConfig.dark(),
        ),
      );
      expect(find.text('There is no connection.'), findsOneWidget);
      expect(
        find.text(ErrorState.defaultTitle),
        compact ? findsNothing : findsOneWidget,
      );
      await tester.tap(find.text('Try again'));
      expect(retries, 1);
    });
  }

  testWidgets('a short refresh list can still be pulled', (tester) async {
    var refreshed = 0;
    await tester.pumpWidget(
      _wrap(
        AppRefreshList(
          onRefresh: () async => refreshed++,
          children: const [Text('short')],
        ),
      ),
    );
    await tester.fling(find.text('short'), const Offset(0, 400), 1000);
    await tester.pumpAndSettle();
    expect(refreshed, 1);
  });
}
