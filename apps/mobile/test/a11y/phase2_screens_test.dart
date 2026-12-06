import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_riverpod/misc.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/theme/flex_theme_config.dart';
import 'package:mobile/features/auth/data/models/user_model.dart';
import 'package:mobile/features/auth/data/two_factor_repository.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/bookings/data/booking_models.dart';
import 'package:mobile/features/bookings/data/bookings_repository.dart';
import 'package:mobile/features/bookings/presentation/providers/bookings_providers.dart';
import 'package:mobile/features/expedite/expedite_routes.dart';
import 'package:mobile/features/expedite/presentation/providers/expedite_providers.dart';
import 'package:mobile/features/history/data/history_cache.dart';
import 'package:mobile/features/history/presentation/providers/history_providers.dart';
import 'package:mobile/features/history/presentation/screens/documents_screen.dart';
import 'package:mobile/features/history/presentation/screens/transaction_detail_screen.dart';
import 'package:mobile/features/history/presentation/screens/transactions_screen.dart';
import 'package:mobile/features/payments/presentation/providers/payment_progress_controller.dart';
import 'package:mobile/features/payments/presentation/providers/payments_providers.dart';
import 'package:mobile/features/payments/presentation/providers/receipt_providers.dart';
import 'package:mobile/features/payments/presentation/screens/payment_return_screen.dart';
import 'package:mobile/features/payments/presentation/screens/payment_screen.dart';
import 'package:mobile/features/payments/presentation/screens/receipt_screen.dart';
import 'package:mobile/features/payments/presentation/providers/pay_controller.dart';
import 'package:mobile/features/profile/data/account_repository.dart';
import 'package:mobile/features/profile/data/profile_repository.dart';
import 'package:mobile/features/profile/presentation/screens/complete_profile_screen.dart';
import 'package:mobile/features/profile/presentation/screens/edit_profile_screen.dart';
import 'package:mobile/features/profile/presentation/screens/mobile_number_screen.dart';
import 'package:mobile/features/profile/presentation/screens/security/change_password_screen.dart';
import 'package:mobile/features/profile/presentation/screens/security/security_screen.dart';
import 'package:mobile/features/verification/presentation/providers/verification_providers.dart';
import 'package:mobile/features/verification/presentation/screens/verification_screen.dart';
import 'package:mobile/features/verification/presentation/screens/verify_by_number_screen.dart';
import 'package:mobile/features/bookings/presentation/screens/booking_wizard_screen.dart';
import 'package:mobile/shared/widgets/app_card.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../features/expedite/expedite_test.dart' as expedite;
import '../features/history/fakes.dart';
import '../features/history/samples.dart';
import '../features/payments/fakes.dart';
import '../features/profile/account_fakes.dart';
import '../features/verification/fakes.dart';

/// Accessibility and responsive layout, phase 2: the booking, payment, history, verification,
/// expedite and account screens on a small phone with 200% text, on a
/// tablet, and against the accessibility guidelines.

const _smallPhone = Size(360, 640);
const _tabletLandscape = Size(1280, 800);

final _guidelines = <String, AccessibilityGuideline>{
  'Android tap targets': androidTapTargetGuideline,
  'iOS tap targets': iOSTapTargetGuideline,
  'labelled tap targets': labeledTapTargetGuideline,
  'text contrast': textContrastGuideline,
};

final _user = UserModel(
  id: 'user-1',
  name: 'Juan Dela Cruz',
  email: 'juan@example.test',
);

/// One screen with the fakes it needs.
class _Screen {
  const _Screen(this.name, this.build, {this.overrides = const []});

  final String name;
  final Widget Function() build;
  final List<Override> overrides;
}

/// The services and locations the expedite form offers.
class _FakeBookings extends BookingsRepository {
  _FakeBookings() : super(Dio());

  @override
  Future<List<BookableService>> availableServices() async => const [
    BookableService(
      id: 3,
      name: 'Physical Examination',
      categoryName: 'Medical',
      feeCentavos: 50000,
    ),
  ];

  @override
  Future<List<BookableLocation>> availableLocations() async => const [
    BookableLocation(id: 2, name: 'Manila', address: 'Port Area'),
  ];

  @override
  Future<Booking?> unpaidBooking() async => null;
}

List<_Screen> _screens() {
  final history = FakeHistoryRepository()
    ..onBookings = (() async => [
      summaryJson(),
      summaryJson(
        id: 99,
        reference: 'QSPS261203AB12CD',
        status: 'pending_payment',
        clientStatus: 'Pending',
      ),
    ])
    ..onDetail = ((_) async => detailJson())
    ..onDocuments = (() async => [documentJson()]);
  final historyOverrides = <Override>[
    historyRepositoryProvider.overrideWithValue(history),
    historyCacheProvider.overrideWith((ref) async => HistoryCache()),
    currentUserProvider.overrideWithValue(_user),
  ];

  final payments = FakePaymentsRepository()
    ..onChannels = ((_) async => channelsOf())
    ..onStatus = ((_) async => statusOf(
      status: 'succeeded',
      bookingStatus: 'paid',
      receiptNumber: 'RCP20260007',
    ))
    ..onReceipt = ((_, _) async => receiptFileOf());
  final paymentOverrides = <Override>[
    paymentsRepositoryProvider.overrideWithValue(payments),
    paymentPollDelayProvider.overrideWithValue((_) async {}),
    receiptViewBuilderProvider.overrideWithValue(
      (file) => const Center(child: Text('PDF')),
    ),
  ];

  final profile = FakeProfileRepository(fakeProfile());
  final account = FakeAccountRepository(
    fakeSettings(mobile: '09171234567', verified: false),
  );
  final accountOverrides = <Override>[
    authStateProvider.overrideWith(SignedOutAuth.new),
    profileRepositoryProvider.overrideWithValue(profile),
    accountRepositoryProvider.overrideWithValue(account),
    twoFactorRepositoryProvider.overrideWithValue(FakeTwoFactorRepository()),
  ];

  final expediteRepo = expedite.FakeExpediteRepository(
    requests: [
      expedite.requestOf(),
      expedite.requestOf(status: 'approved', withSlot: true),
    ],
  );
  final expediteOverrides = <Override>[
    expediteRepositoryProvider.overrideWithValue(expediteRepo),
    bookingsRepositoryProvider.overrideWithValue(_FakeBookings()),
  ];

  return [
    _Screen(
      'My bookings',
      () => const TransactionsScreen(),
      overrides: historyOverrides,
    ),
    _Screen(
      'Booking details',
      () => const TransactionDetailScreen(bookingId: 98),
      overrides: historyOverrides,
    ),
    _Screen(
      'My Documents',
      () => const DocumentsScreen(),
      overrides: historyOverrides,
    ),
    _Screen(
      'Pay online',
      () => const PaymentScreen(
        args: PayArgs(bookingId: 41, referenceNumber: 'QSPS2612027YLJFX'),
      ),
      overrides: paymentOverrides,
    ),
    _Screen(
      'Payment return',
      () => const PaymentReturnScreen(paymentId: 7),
      overrides: paymentOverrides,
    ),
    _Screen(
      'e-Receipt',
      () => const ReceiptScreen(
        args: ReceiptArgs(paymentId: 7, receiptNumber: 'RCP20260007'),
      ),
      overrides: paymentOverrides,
    ),
    _Screen('Verify by number', () => const VerifyByNumberScreen()),
    _Screen(
      'Verification result',
      () => VerificationScreen(
        args: VerificationArgs(
          request: scannedRequest('https://qsps.boq.gov.ph/verify/abc'),
        ),
      ),
      overrides: [
        verificationRepositoryProvider.overrideWithValue(
          FakeVerificationRepository()
            ..onToken = ((_) async => verificationOf()),
        ),
      ],
    ),
    _Screen(
      'Book an appointment',
      () => const BookingWizardScreen(),
      overrides: [
        bookingsRepositoryProvider.overrideWithValue(_FakeBookings()),
      ],
    ),
    _Screen(
      'Expedite requests',
      () => const _ExpediteAt(ExpediteRoutes.requests),
      overrides: expediteOverrides,
    ),
    _Screen(
      'New expedite request',
      () => const _ExpediteAt(ExpediteRoutes.newRequest),
      overrides: expediteOverrides,
    ),
    _Screen(
      'Complete profile',
      () => const CompleteProfileScreen(),
      overrides: accountOverrides,
    ),
    _Screen(
      'Edit profile',
      () => const EditProfileScreen(),
      overrides: accountOverrides,
    ),
    _Screen(
      'Change password',
      () => const ChangePasswordScreen(),
      overrides: accountOverrides,
    ),
    _Screen(
      'Mobile number',
      () => const MobileNumberScreen(),
      overrides: accountOverrides,
    ),
    _Screen(
      'Two-step verification',
      () => const SecurityScreen(),
      overrides: accountOverrides,
    ),
  ];
}

/// Marks a screen that brings its own router (the expedite screens).
class _ExpediteAt extends StatelessWidget {
  const _ExpediteAt(this.location);

  final String location;

  @override
  Widget build(BuildContext context) => const SizedBox.shrink();
}

Future<void> _pump(
  WidgetTester tester,
  _Screen screen, {
  Size size = _smallPhone,
  double textScale = 1,
  ThemeData? theme,
}) async {
  tester.view.physicalSize = size * 2;
  tester.view.devicePixelRatio = 2;
  addTearDown(tester.view.reset);

  final child = screen.build();
  final routes = child is _ExpediteAt
      ? <RouteBase>[...expediteRoutes]
      : <RouteBase>[GoRoute(path: '/', builder: (_, _) => child)];
  final router = GoRouter(
    initialLocation: child is _ExpediteAt ? child.location : '/',
    routes: routes,
    // Any button that navigates lands on a plain page.
    errorBuilder: (_, state) => Scaffold(body: Text('OPENED ${state.uri}')),
  );
  addTearDown(router.dispose);

  await tester.pumpWidget(
    ProviderScope(
      overrides: screen.overrides,
      child: MaterialApp.router(
        theme: theme ?? FlexThemeConfig.light(),
        routerConfig: router,
        builder: (context, child) => MediaQuery(
          data: MediaQuery.of(
            context,
          ).copyWith(textScaler: TextScaler.linear(textScale)),
          child: child!,
        ),
      ),
    ),
  );
  await tester.pumpAndSettle();
}

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues({});
    FlutterSecureStorage.setMockInitialValues({});
  });

  for (final screen in _screens()) {
    group(screen.name, () {
      testWidgets('no overflow on a 360x640 phone at 200% text', (
        tester,
      ) async {
        await _pump(tester, screen, textScale: 2);
        expect(tester.takeException(), isNull);
      });

      testWidgets('no overflow on a 1280x800 tablet', (tester) async {
        await _pump(tester, screen, size: _tabletLandscape);
        expect(tester.takeException(), isNull);
        // Cards and fields stop at the content width.
        for (final card in find.byType(AppCard).evaluate()) {
          expect(
            (card.renderObject! as RenderBox).size.width,
            lessThanOrEqualTo(560),
            reason: '${screen.name}: a card stretches across the tablet',
          );
        }
        for (final field in find.byType(EditableText).evaluate()) {
          expect(
            (field.renderObject! as RenderBox).size.width,
            lessThanOrEqualTo(560),
            reason: '${screen.name}: a text field stretches across the tablet',
          );
        }
      });

      for (final (themeName, theme) in [
        ('light', FlexThemeConfig.light()),
        ('dark', FlexThemeConfig.dark()),
      ]) {
        for (final entry in _guidelines.entries) {
          testWidgets('meets ${entry.key} ($themeName)', (tester) async {
            final handle = tester.ensureSemantics();
            await _pump(
              tester,
              screen,
              size: const Size(400, 900),
              theme: theme,
            );
            await expectLater(tester, meetsGuideline(entry.value));
            handle.dispose();
          });
        }
      }
    });
  }
}
