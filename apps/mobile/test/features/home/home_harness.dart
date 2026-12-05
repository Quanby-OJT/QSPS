import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_riverpod/misc.dart' show Override;
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/navigation/app_router.dart';
import 'package:mobile/core/theme/flex_theme_config.dart';
import 'package:mobile/core/theme/theme_provider.dart';
import 'package:mobile/features/announcements/data/active_announcement.dart';
import 'package:mobile/features/auth/data/models/user_model.dart';
import 'package:mobile/features/auth/presentation/providers/app_lock_provider.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/bookings/data/booking_models.dart';
import 'package:mobile/features/bookings/presentation/providers/bookings_providers.dart';
import 'package:mobile/features/history/data/history_models.dart';
import 'package:mobile/features/history/data/history_service.dart';
import 'package:mobile/features/history/presentation/providers/history_providers.dart';
import 'package:mobile/features/home/presentation/screens/home_screen.dart';
import 'package:mobile/features/home/data/demo_mode.dart';
import 'package:mobile/features/home/presentation/providers/home_providers.dart';

final testUser = UserModel(
  id: 'user-1',
  name: 'Juana Dela Cruz',
  email: 'juana@example.test',
  createdAt: DateTime.utc(2026, 3, 14, 2),
);

/// A paid booking with one visit at [startsAt] in Manila.
BookingSummary paidBooking({
  int id = 7,
  String reference = 'QSPS-DEMOAB-X7Y8Z9',
  String status = 'paid',
  required DateTime startsAt,
  String itemStatus = 'booked',
}) {
  return BookingSummary(
    id: id,
    referenceNumber: reference,
    status: status,
    clientStatus: 'Paid',
    isLegacy: false,
    totalCentavos: 50000,
    payOnsite: false,
    holdExpiresAt: null,
    createdAt: DateTime.utc(2026, 12, 1),
    items: [
      BookingItem(
        id: id * 10,
        serviceId: 1,
        serviceName: 'Medical certificate',
        locationId: 1,
        locationName: 'Manila',
        scheduleSlotId: 1,
        startsAt: startsAt,
        endsAt: startsAt.add(const Duration(hours: 1)),
        feeCentavos: 50000,
        rescheduleCount: 0,
        status: itemStatus,
      ),
    ],
  );
}

/// Every provider the Home shell reads, answered without a server.
List<Override> homeOverrides({
  List<BookingSummary> bookings = const [],
  ActiveAnnouncement? announcement,
  DemoModeStatus demo = DemoModeStatus.off,
}) {
  return [
    currentUserProvider.overrideWithValue(testUser),
    themeModeProvider.overrideWithValue(ThemeMode.light),
    biometricAvailableProvider.overrideWith((ref) async => false),
    unpaidBookingProvider.overrideWith(
      (ref) async => const Lookup<Booking?>.loaded(null),
    ),
    myBookingsProvider.overrideWith(
      (ref) async => Lookup.loaded(HistoryResult.fresh(bookings)),
    ),
    myDocumentsProvider.overrideWith(
      (ref) async =>
          Lookup.loaded(HistoryResult.fresh(const <DocumentSummary>[])),
    ),
    homeAnnouncementProvider.overrideWith((ref) async => announcement),
    demoModeProvider.overrideWith((ref) async => demo),
  ];
}

/// Opens the Home shell inside a router whose other screens are stand-ins
/// that only show their name.
Future<GoRouter> pumpHome(
  WidgetTester tester, {
  List<BookingSummary> bookings = const [],
  ActiveAnnouncement? announcement,
  Size size = const Size(400, 900),
  double textScale = 1,
  ThemeData? theme,
  TargetPlatform? platform,
}) async {
  tester.view.physicalSize = size * 2;
  tester.view.devicePixelRatio = 2;
  addTearDown(tester.view.reset);

  Widget stub(String name) => Scaffold(
    appBar: AppBar(title: Text(name)),
    body: Center(child: Text('$name OPENED')),
  );

  final router = GoRouter(
    initialLocation: AppRoutes.home,
    routes: [
      GoRoute(
        path: AppRoutes.home,
        builder: (context, state) => const HomeScreen(),
      ),
      GoRoute(path: AppRoutes.scan, builder: (_, _) => stub('SCANNER')),
      GoRoute(path: AppRoutes.book, builder: (_, _) => stub('WIZARD')),
      GoRoute(path: AppRoutes.help, builder: (_, _) => stub('HELP')),
      GoRoute(
        path: AppRoutes.verifyByNumber,
        builder: (_, _) => stub('TYPE NUMBER'),
      ),
      GoRoute(
        path: AppRoutes.transactionDetail,
        builder: (_, state) =>
            stub('DETAIL ${state.pathParameters['bookingId']}'),
      ),
      GoRoute(
        path: '/account/:page',
        builder: (_, state) => stub('ACCOUNT ${state.pathParameters['page']}'),
      ),
      GoRoute(
        path: AppRoutes.deleteAccount,
        builder: (_, _) => stub('DELETE ACCOUNT'),
      ),
    ],
  );
  addTearDown(router.dispose);

  final base = theme ?? FlexThemeConfig.light();
  await tester.pumpWidget(
    ProviderScope(
      overrides: homeOverrides(bookings: bookings, announcement: announcement),
      child: MaterialApp.router(
        theme: platform == null ? base : base.copyWith(platform: platform),
        routerConfig: router,
        // A plain linear scale (devices may scale small text less).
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
  return router;
}
