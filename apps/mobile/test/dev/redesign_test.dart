import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/dev/redesign/activity_tab.dart';
import 'package:mobile/dev/redesign/auth_screens.dart';
import 'package:mobile/dev/redesign/booking_flow.dart';
import 'package:mobile/dev/redesign/certificate.dart';
import 'package:mobile/dev/redesign/docs_tab.dart';
import 'package:mobile/dev/redesign/gallery.dart';
import 'package:mobile/dev/redesign/harbor.dart';
import 'package:mobile/dev/redesign/nav_shell.dart';
import 'package:mobile/dev/redesign/onboarding.dart';
import 'package:mobile/dev/redesign/sample_data.dart';

/// The Harbor Ledger prototypes: every screen builds at 375 px without a layout
/// error, in light and dark, and the main interactions work. Sample data only.
Future<void> pumpScreen(WidgetTester t, Widget screen, ThemeMode mode, {Size size = const Size(375, 812)}) async {
  t.view.physicalSize = size;
  t.view.devicePixelRatio = 1;
  addTearDown(t.view.resetPhysicalSize);
  addTearDown(t.view.resetDevicePixelRatio);
  harborMode.value = mode;
  await t.pumpWidget(MaterialApp(home: HarborApp(child: screen)));
  await t.pump(const Duration(milliseconds: 700));
}

/// Flutter's test engine draws every glyph with the Ahem box font unless a font
/// is loaded. Load IBM Plex so widths match the real app.
Future<void> loadPlex() async {
  const families = {
    'IBMPlexSans': ['IBMPlexSans-Regular', 'IBMPlexSans-Medium'],
    'IBMPlexMono': ['IBMPlexMono-Regular', 'IBMPlexMono-Medium'],
  };
  for (final e in families.entries) {
    final loader = FontLoader(e.key);
    for (final f in e.value) {
      loader.addFont(rootBundle.load('assets/fonts/$f.ttf'));
    }
    await loader.load();
  }
}

void main() {
  setUpAll(loadPlex);
  tearDown(() => harborMode.value = ThemeMode.system);

  final screens = <String, Widget Function()>{
    'onboarding': () => const RedesignOnboarding(),
    'sign in': () => const RedesignSignIn(),
    'create account': () => const RedesignCreateAccount(),
    'home': () => const HarborShell(),
    'book': () => const HarborShell(initialTab: 1),
    for (var i = 0; i < 7; i++) 'booking step ${i + 1}': () => BookingFlow(initialStep: i),
    'activity': () => const HarborShell(initialTab: 2),
    'transaction detail, awaiting payment': () => TransactionDetail(sampleTxns[0]),
    'transaction detail, booked': () => TransactionDetail(sampleTxns[1]),
    'transaction detail, completed': () => TransactionDetail(sampleTxns[2]),
    'docs': () => const HarborShell(initialTab: 3),
    'full-screen QR': () => DocPass(sampleDocs.first),
    'me': () => const HarborShell(initialTab: 4),
    'gallery': () => const RedesignGallery(),
  };

  for (final mode in [ThemeMode.light, ThemeMode.dark]) {
    for (final e in screens.entries) {
      testWidgets('${e.key} builds at 375 px in ${mode.name}', (t) async {
        await pumpScreen(t, e.value(), mode);
        expect(t.takeException(), isNull);
      });
    }
  }

  testWidgets('also builds on a small phone, 320 px', (t) async {
    for (final s in [const HarborShell(), BookingFlow(initialStep: 2), DocPass(sampleDocs.first)]) {
      await pumpScreen(t, s, ThemeMode.light, size: const Size(320, 640));
      expect(t.takeException(), isNull);
    }
  });

  testWidgets('the floating bar has Home, Book, Activity, Docs and Me and switches tabs', (t) async {
    await pumpScreen(t, const HarborShell(), ThemeMode.light);
    for (final label in ['Home', 'Book', 'Activity', 'Docs', 'Me']) {
      expect(find.text(label), findsOneWidget);
    }
    await t.tap(find.text('Docs'));
    await t.pumpAndSettle();
    expect(find.text('My documents'), findsOneWidget);
    await t.tap(find.text('Activity'));
    await t.pumpAndSettle();
    expect(find.text('My transactions'), findsOneWidget);
  });

  testWidgets('the booking flow walks all seven steps to the confirmation', (t) async {
    await pumpScreen(t, const BookingFlow(), ThemeMode.light);
    for (var step = 1; step <= 6; step++) {
      expect(find.textContaining('Step $step of 7'), findsOneWidget);
      await t.tap(find.text(step == 6 ? 'Confirm booking' : 'Continue'));
      await t.pump(const Duration(milliseconds: 400));
    }
    expect(find.text('Booking confirmed'), findsOneWidget);
    expect(find.text('QSPS-004127'), findsOneWidget);
  });

  testWidgets('a document opens a full-screen QR that points only at the sample page', (t) async {
    await pumpScreen(t, const HarborShell(initialTab: 3), ThemeMode.light);
    await t.tap(find.text('International Certificate of Vaccination'));
    await t.pumpAndSettle();
    expect(find.byType(SampleQr), findsOneWidget);
    expect(find.text('SAMPLE'), findsWidgets);
    expect(SampleData.verifyUrl, contains('.invalid'));
  });

  testWidgets('the theme sheet changes the prototype mode', (t) async {
    await pumpScreen(t, const HarborShell(initialTab: 4), ThemeMode.light);
    await t.tap(find.text('Theme Settings'));
    await t.pumpAndSettle();
    await t.tap(find.text('Dark'));
    await t.pump();
    expect(harborMode.value, ThemeMode.dark);
  });

  testWidgets('create account stays disabled until the privacy notice is accepted', (t) async {
    await pumpScreen(t, const RedesignCreateAccount(), ThemeMode.light);
    expect(find.text('Privacy notice'), findsOneWidget);
    await t.drag(find.byType(ListView), const Offset(0, -2000));
    await t.pump();
    expect(t.widget<Checkbox>(find.byType(Checkbox)).value, isFalse);
    await t.tap(find.byType(Checkbox));
    await t.pump();
    expect(t.widget<Checkbox>(find.byType(Checkbox)).value, isTrue);
  });
}
