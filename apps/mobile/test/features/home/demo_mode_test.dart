import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/app_colors.dart';
import 'package:mobile/core/theme/flex_theme_config.dart';
import 'package:mobile/core/widgets/demo_mode_banner.dart';
import 'package:mobile/features/home/data/demo_mode.dart';

Dio _dioAnswering(int status, [String body = '{"message":"Not Found"}']) =>
    Dio()..httpClientAdapter = _Adapter(status, body);

class _Adapter implements HttpClientAdapter {
  _Adapter(this.status, this.body);

  final int status;
  final String body;

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<List<int>>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    return ResponseBody.fromString(
      body,
      status,
      headers: {
        Headers.contentTypeHeader: [Headers.jsonContentType],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}

/// The demo-mode banner (shown while the server runs with DEMO_MODE on).
void main() {
  group('reading the switch', () {
    test('a server without the fields is not a demo', () {
      expect(DemoModeStatus.fromJson(const <String, Object?>{}).enabled, false);
      expect(DemoModeStatus.fromJson(null).enabled, false);
      expect(DemoModeStatus.fromJson('yes').enabled, false);
    });

    test('demoMode true without text uses the default banner text', () {
      final status = DemoModeStatus.fromJson({
        'demoMode': true,
        'demoBannerText': null,
      });
      expect(status.enabled, true);
      expect(status.label, 'DEMO MODE: simulated payments and messages');
    });

    test("the server's banner text wins when given", () {
      final status = DemoModeStatus.fromJson({
        'demoMode': true,
        'demoBannerText': ' Demo: nothing here is real ',
      });
      expect(status.label, 'Demo: nothing here is real');
    });

    test('only a real true turns it on', () {
      expect(DemoModeStatus.fromJson({'demoMode': 'true'}).enabled, false);
      expect(DemoModeStatus.fromJson({'demoMode': false}).enabled, false);
    });

    test('an endpoint that is missing (404) means no banner', () async {
      final repository = DemoModeRepository(_dioAnswering(404));
      expect((await repository.fetch()).enabled, false);
    });

    test('reads the merged WT-A answer (GET /v1/mobile/demo-mode)', () async {
      final on = DemoModeRepository(
        _dioAnswering(
          200,
          '{"demoMode":true,"demoBannerText":"DEMO MODE: simulated payments '
          'and messages"}',
        ),
      );
      final status = await on.fetch();
      expect(status.enabled, true);
      expect(status.label, 'DEMO MODE: simulated payments and messages');

      final off = DemoModeRepository(
        _dioAnswering(200, '{"demoMode":false,"demoBannerText":null}'),
      );
      expect((await off.fetch()).enabled, false);
    });

    test('the endpoint is the public mobile demo-mode route', () {
      expect(DemoModeRepository.endpoint, endsWith('/mobile/demo-mode'));
    });
  });

  group('the banner', () {
    Future<void> pump(WidgetTester tester, DemoModeStatus status) async {
      await tester.pumpWidget(
        ProviderScope(
          overrides: [demoModeProvider.overrideWith((ref) async => status)],
          child: MaterialApp(
            theme: FlexThemeConfig.light(),
            builder: (context, child) => DemoModeFrame(child: child!),
            home: const Scaffold(body: Text('SCREEN')),
          ),
        ),
      );
      await tester.pumpAndSettle();
    }

    testWidgets('is shown above every screen while demo mode is on', (
      tester,
    ) async {
      await pump(tester, const DemoModeStatus(enabled: true));

      expect(
        find.text('DEMO MODE: simulated payments and messages'),
        findsOneWidget,
      );
      expect(find.text('SCREEN'), findsOneWidget);
      // Above the screen, not over it.
      expect(
        tester.getBottomLeft(find.byType(DemoModeBanner)).dy,
        lessThanOrEqualTo(tester.getTopLeft(find.byType(Scaffold)).dy),
      );
    });

    testWidgets('is absent while demo mode is off', (tester) async {
      await pump(tester, DemoModeStatus.off);

      expect(find.byType(DemoModeBanner), findsNothing);
      expect(find.textContaining('DEMO MODE'), findsNothing);
      expect(find.text('SCREEN'), findsOneWidget);
    });

    for (final (name, theme) in [
      ('light', FlexThemeConfig.light()),
      ('dark', FlexThemeConfig.dark()),
    ]) {
      testWidgets('takes its colours from the theme ($name)', (tester) async {
        await tester.pumpWidget(
          MaterialApp(
            theme: theme,
            home: const Scaffold(body: DemoModeBanner()),
          ),
        );
        final colors = theme.extension<AppColors>()!;
        final material = tester.widget<Material>(
          find.descendant(
            of: find.byType(DemoModeBanner),
            matching: find.byType(Material),
          ),
        );
        expect(material.color, colors.warningContainer);
        final text = tester.widget<Text>(
          find.byKey(const ValueKey('demo-mode-banner-text')),
        );
        expect(text.style?.color, colors.onWarningContainer);
      });
    }
  });

  group('the demo SMS hint', () {
    Future<void> pump(WidgetTester tester, DemoModeStatus status) async {
      await tester.pumpWidget(
        ProviderScope(
          overrides: [demoModeProvider.overrideWith((ref) async => status)],
          child: MaterialApp(
            theme: FlexThemeConfig.light(),
            home: const Scaffold(body: DemoSmsHint()),
          ),
        ),
      );
      await tester.pumpAndSettle();
    }

    testWidgets('says where demo codes go while demo mode is on', (
      tester,
    ) async {
      await pump(tester, const DemoModeStatus(enabled: true));
      expect(find.text(DemoSmsHint.text), findsOneWidget);
    });

    testWidgets('is absent while demo mode is off', (tester) async {
      await pump(tester, DemoModeStatus.off);
      expect(find.text(DemoSmsHint.text), findsNothing);
    });
  });
}
