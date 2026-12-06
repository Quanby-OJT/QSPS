import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/constants/realtime_constants.dart';
import 'package:mobile/features/push/data/install_id_push_messaging.dart';
import 'package:mobile/features/push/data/push_messaging.dart';
import 'package:mobile/features/push/data/push_routes.dart';
import 'package:mobile/features/push/presentation/providers/push_providers.dart';
import 'package:mobile/shared/widgets/app_toast.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  const notice = PushNotice(
    title: 'Payment received',
    body: 'We received your payment. Reference: REF-ABC',
    data: {
      'template': 'payment_received',
      'referenceNumber': 'REF-ABC',
      'paymentId': '20',
    },
  );

  Future<void> pumpApp(WidgetTester tester) => tester.pumpWidget(
    MaterialApp(
      scaffoldMessengerKey: AppToast.messengerKey,
      home: const Scaffold(body: SizedBox.shrink()),
    ),
  );

  testWidgets(
    'in the foreground: a banner whose View action opens the screen',
    (tester) async {
      await pumpApp(tester);
      Map<String, dynamic>? opened;
      var background = 0;
      showRealtimeNotice(
        notice,
        foreground: true,
        open: (data) => opened = data,
        showInBackground: ({required title, required body, payload}) async =>
            background++,
      );
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 300));

      expect(find.text('Payment received'), findsOneWidget);
      expect(find.text(notice.body!), findsOneWidget);
      expect(background, 0);

      await tester.tap(find.text('View'));
      await tester.pump();
      expect(opened, notice.data);
      expect(pushLocation(opened!), isNot('/'));
    },
  );

  testWidgets('in the background: a phone notification with the deep link', (
    tester,
  ) async {
    await pumpApp(tester);
    final shown = <Map<String, String?>?>[];
    showRealtimeNotice(
      notice,
      foreground: false,
      open: (_) => fail('nothing opens before a tap'),
      showInBackground: ({required title, required body, payload}) async {
        expect(title, 'Payment received');
        shown.add(payload);
      },
    );
    await tester.pump();
    expect(find.text('View'), findsNothing);
    expect(shown, [
      {
        'template': 'payment_received',
        'referenceNumber': 'REF-ABC',
        'paymentId': '20',
      },
    ]);
  });

  group('InstallIdPushMessaging', () {
    late SharedPreferences prefs;

    setUp(() async {
      SharedPreferences.setMockInitialValues({});
      prefs = await SharedPreferences.getInstance();
    });

    test('keeps one install id until it is deleted', () async {
      final messaging = InstallIdPushMessaging(prefs);
      final first = await messaging.getToken();
      expect(first, startsWith(InstallIdPushMessaging.prefix));
      // The server accepts 20 to 4096 printable characters.
      expect(first!.length, greaterThanOrEqualTo(20));
      expect(RegExp(r'^[\x21-\x7e]+$').hasMatch(first), isTrue);
      expect(await messaging.getToken(), first);

      await messaging.deleteToken();
      expect(await messaging.getToken(), isNot(first));
    });

    test('in-app delivery needs no phone permission', () async {
      var asked = 0;
      final messaging = InstallIdPushMessaging(
        prefs,
        askPhone: () async {
          asked++;
          throw Exception('denied');
        },
      );
      expect(await messaging.isAllowed(), isTrue);
      expect(await messaging.requestPermission(), isTrue);
      expect(asked, 1);
    });
  });

  test('the socket URL and path follow the API base URL', () {
    expect(
      RealtimeConstants.namespaceUrl('https://api.example.test/api').toString(),
      'https://api.example.test/realtime',
    );
    expect(
      RealtimeConstants.socketPath('https://api.example.test/api/'),
      '/api/socket.io',
    );
    expect(
      RealtimeConstants.namespaceUrl('http://10.0.2.2:3000/api').toString(),
      'http://10.0.2.2:3000/realtime',
    );
  });
}
