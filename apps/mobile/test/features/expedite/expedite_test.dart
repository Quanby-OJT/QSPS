import 'package:dio/dio.dart';
import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/navigation/app_router.dart';
import 'package:mobile/features/bookings/data/booking_failures.dart';
import 'package:mobile/features/bookings/data/booking_models.dart';
import 'package:mobile/features/bookings/data/bookings_repository.dart';
import 'package:mobile/features/bookings/presentation/providers/bookings_providers.dart';
import 'package:mobile/features/expedite/data/expedite_endpoints.dart';
import 'package:mobile/features/expedite/data/expedite_models.dart';
import 'package:mobile/features/expedite/data/expedite_repository.dart';
import 'package:mobile/features/expedite/expedite_routes.dart';
import 'package:mobile/features/expedite/presentation/providers/expedite_providers.dart';
import 'package:mobile/features/expedite/presentation/screens/expedite_request_form_screen.dart';
import 'package:mobile/features/expedite/presentation/screens/expedite_requests_screen.dart';

/// An expedite repository the tests control.
class FakeExpediteRepository extends ExpediteRepository {
  FakeExpediteRepository({this.enabled = true, this.requests = const []})
    : super(Dio());

  bool enabled;
  List<ExpediteRequest> requests;
  BookingForm? formAnswer;
  List<PolicySummary> policyAnswer = const [];
  Object? submitError;

  final List<ExpediteDraft> submitted = [];
  final List<String> keys = [];
  final List<String> uploads = [];

  @override
  Future<bool> isEnabled() async => enabled;

  @override
  Future<List<ExpediteRequest>> myRequests() async => requests;

  @override
  Future<BookingForm?> form(int serviceId) async => formAnswer;

  @override
  Future<List<PolicySummary>> policies(int serviceId) async => policyAnswer;

  @override
  Future<FormUpload> uploadTravelDocument({
    required String path,
    required String fileName,
    required String contentType,
  }) async {
    uploads.add('$fileName:$contentType');
    return FormUpload(
      fileKey: 'form-uploads/user-1/0f0e0d0c-0b0a-4909-8807-060504030201.pdf',
      fileName: fileName,
      contentType: contentType,
      sizeBytes: 1200,
    );
  }

  @override
  Future<ExpediteRequest> submit(
    ExpediteDraft draft, {
    required String idempotencyKey,
  }) async {
    final error = submitError;
    if (error != null) throw error;
    submitted.add(draft);
    keys.add(idempotencyKey);
    return requestOf(status: 'pending_approval');
  }
}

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
}

Map<String, dynamic> requestJson({
  String status = 'pending_approval',
  String? rejectionReason,
  bool withSlot = false,
}) => {
  'bookingId': 77,
  'referenceNumber': 'QSPS-261206-EXP001',
  'status': status,
  'serviceId': 3,
  'serviceName': 'Physical Examination',
  'locationId': 2,
  'locationName': 'Manila',
  'requestedDate': '2026-12-20',
  'reason': 'My flight leaves on this date.',
  'travelDocumentName': 'itinerary.pdf',
  'feeCentavos': 50000,
  'createdAt': '2026-12-06T01:00:00.000Z',
  'decidedAt': status == 'pending_approval' ? null : '2026-12-06T03:00:00.000Z',
  'rejectionReason': rejectionReason,
  'assignedSlot': withSlot
      ? {
          'scheduleSlotId': 10,
          'startsAt': '2026-12-20T00:00:00.000Z',
          'endsAt': '2026-12-20T02:00:00.000Z',
        }
      : null,
  'holdExpiresAt': withSlot ? '2026-12-07T03:00:00.000Z' : null,
};

ExpediteRequest requestOf({
  String status = 'pending_approval',
  String? rejectionReason,
  bool withSlot = false,
}) => ExpediteRequest.fromJson(
  requestJson(
    status: status,
    rejectionReason: rejectionReason,
    withSlot: withSlot,
  ),
);

/// Which booking the "Open booking" button asked for.
String? openedLocation;

Future<void> pumpAt(
  WidgetTester tester,
  FakeExpediteRepository repository,
  String location, {
  TravelDocumentPicker? picker,
}) async {
  tester.view.physicalSize = const Size(800, 3000);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.resetPhysicalSize);
  addTearDown(tester.view.resetDevicePixelRatio);
  openedLocation = null;

  final router = GoRouter(
    initialLocation: ExpediteRoutes.requests,
    routes: [
      ...expediteRoutes,
      GoRoute(
        path: AppRoutes.transactionDetail,
        builder: (context, state) {
          openedLocation = state.matchedLocation;
          return const Scaffold(body: Text('BOOKING SCREEN'));
        },
      ),
      GoRoute(
        path: AppRoutes.book,
        builder: (context, state) =>
            const Scaffold(body: Text('BOOKING WIZARD')),
      ),
    ],
  );
  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        expediteRepositoryProvider.overrideWithValue(repository),
        bookingsRepositoryProvider.overrideWithValue(_FakeBookings()),
        expediteDatePickerProvider.overrideWithValue(
          (context, current) async => '2026-12-20',
        ),
        if (picker != null)
          travelDocumentPickerProvider.overrideWithValue(picker),
      ],
      child: MaterialApp.router(routerConfig: router),
    ),
  );
  await tester.pumpAndSettle();
  if (location != ExpediteRoutes.requests) {
    router.push(location);
    await tester.pumpAndSettle();
  }
}

Future<void> fillForm(WidgetTester tester, {String reason = ''}) async {
  await tester.tap(find.byType(DropdownButtonFormField<int>).at(0));
  await tester.pumpAndSettle();
  await tester.tap(find.text('Physical Examination · ₱500.00').last);
  await tester.pumpAndSettle();
  await tester.tap(find.byType(DropdownButtonFormField<int>).at(1));
  await tester.pumpAndSettle();
  await tester.tap(find.text('Manila').last);
  await tester.pumpAndSettle();
  await tester.tap(find.byKey(const ValueKey('expedite-date')));
  await tester.pumpAndSettle();
  await tester.enterText(find.byKey(const ValueKey('expedite-reason')), reason);
  await tester.pumpAndSettle();
}

void main() {
  group('models', () {
    test('the endpoints are under /expedite', () {
      expect(ExpediteEndpoints.settings, endsWith('/expedite/settings'));
      expect(ExpediteEndpoints.requests, endsWith('/expedite/requests'));
      expect(ExpediteEndpoints.uploads, endsWith('/expedite/uploads'));
    });

    test('a request reads its phase from the booking status', () {
      expect(requestOf().phase, ExpeditePhase.pending);
      expect(requestOf(status: 'rejected').phase, ExpeditePhase.rejected);
      expect(
        requestOf(status: 'pending_payment').phase,
        ExpeditePhase.approved,
      );
      expect(requestOf(status: 'paid').phase, ExpeditePhase.approved);
      expect(requestOf(status: 'cancelled').phase, ExpeditePhase.closed);
    });

    test('a draft without a travel document sends null', () {
      const draft = ExpediteDraft(
        serviceId: 3,
        locationId: 2,
        requestedDate: '2026-12-20',
        reason: '  My flight leaves soon.  ',
      );
      final json = draft.toJson();
      expect(json['travelDocument'], isNull);
      expect(json['reason'], 'My flight leaves soon.');
      expect(json.containsKey('form'), isFalse);
    });

    test('the reason uses the server limits', () {
      expect(checkExpediteReason('short'), contains('at least 10'));
      expect(checkExpediteReason('A' * 1001), contains('under 1000'));
      expect(checkExpediteReason('A good enough reason'), isNull);
    });
  });

  group('requests screen', () {
    testWidgets('when expedite is off, it explains and offers no request', (
      tester,
    ) async {
      await pumpAt(
        tester,
        FakeExpediteRepository(enabled: false),
        ExpediteRoutes.requests,
      );

      expect(find.text(kExpediteClosedTitle), findsOneWidget);
      expect(find.text(kExpediteClosedMessage), findsOneWidget);
      expect(find.text('Request an expedite'), findsNothing);
    });

    testWidgets('shows each request with its status', (tester) async {
      await pumpAt(
        tester,
        FakeExpediteRepository(
          requests: [
            requestOf(),
            requestOf(
              status: 'rejected',
              rejectionReason: 'No staff that day.',
            ),
            requestOf(status: 'pending_payment', withSlot: true),
          ],
        ),
        ExpediteRoutes.requests,
      );

      expect(find.text('Waiting for approval'), findsOneWidget);
      expect(find.text('Rejected'), findsOneWidget);
      expect(find.text('Reason: No staff that day.'), findsOneWidget);
      expect(find.text('Approved'), findsOneWidget);
      expect(find.textContaining('Booked for Manila'), findsOneWidget);
      expect(find.textContaining('Pay ₱500.00 by'), findsOneWidget);
    });

    testWidgets('an approved request leads to its booking', (tester) async {
      await pumpAt(
        tester,
        FakeExpediteRepository(
          requests: [requestOf(status: 'pending_payment', withSlot: true)],
        ),
        ExpediteRoutes.requests,
      );

      await tester.tap(find.text('Open booking to pay'));
      await tester.pumpAndSettle();

      expect(find.text('BOOKING SCREEN'), findsOneWidget);
      expect(openedLocation, AppRoutes.transaction(77));
    });

    testWidgets('a waiting request blocks a second one', (tester) async {
      await pumpAt(
        tester,
        FakeExpediteRepository(requests: [requestOf()]),
        ExpediteRoutes.requests,
      );

      expect(find.text('Request an expedite'), findsNothing);
      expect(find.textContaining('already have a request'), findsOneWidget);
    });

    testWidgets('nothing sent yet says so', (tester) async {
      await pumpAt(tester, FakeExpediteRepository(), ExpediteRoutes.requests);

      expect(find.text('No expedite requests yet'), findsOneWidget);
      expect(find.text('Request an expedite'), findsOneWidget);
    });
  });

  group('new request form', () {
    testWidgets('when expedite is off, there is no form to send', (
      tester,
    ) async {
      await pumpAt(
        tester,
        FakeExpediteRepository(enabled: false),
        ExpediteRoutes.newRequest,
      );

      expect(find.text(kExpediteClosedTitle), findsOneWidget);
      expect(find.text('Send request'), findsNothing);
    });

    testWidgets('sends a request without a travel document', (tester) async {
      final repository = FakeExpediteRepository();
      await pumpAt(tester, repository, ExpediteRoutes.newRequest);
      await fillForm(tester, reason: 'My flight leaves on this date.');

      await tester.tap(find.text('Send request'));
      await tester.pumpAndSettle();

      expect(repository.submitted, hasLength(1));
      final draft = repository.submitted.single;
      expect(draft.serviceId, 3);
      expect(draft.locationId, 2);
      expect(draft.requestedDate, '2026-12-20');
      expect(draft.travelDocument, isNull);
      expect(repository.keys.single, isNotEmpty);
      expect(find.text('Request sent'), findsOneWidget);
      // Back on the list.
      expect(find.text('Expedite requests'), findsOneWidget);
    });

    testWidgets('sends a request with a travel document', (tester) async {
      final repository = FakeExpediteRepository();
      await pumpAt(
        tester,
        repository,
        ExpediteRoutes.newRequest,
        picker: () async => PlatformFile(
          name: 'itinerary.pdf',
          size: 1200,
          path: '/tmp/itinerary.pdf',
        ),
      );
      await fillForm(tester, reason: 'My flight leaves on this date.');

      await tester.tap(find.text('Attach a travel document'));
      await tester.pumpAndSettle();
      expect(repository.uploads, ['itinerary.pdf:application/pdf']);
      expect(find.text('itinerary.pdf'), findsOneWidget);

      await tester.tap(find.text('Send request'));
      await tester.pumpAndSettle();

      expect(
        repository.submitted.single.travelDocument?.fileName,
        'itinerary.pdf',
      );
    });

    testWidgets('a file that is not a PDF, JPG or PNG is refused', (
      tester,
    ) async {
      final repository = FakeExpediteRepository();
      await pumpAt(
        tester,
        repository,
        ExpediteRoutes.newRequest,
        picker: () async =>
            PlatformFile(name: 'notes.docx', size: 10, path: '/tmp/notes.docx'),
      );

      await tester.tap(find.text('Attach a travel document'));
      await tester.pumpAndSettle();

      expect(repository.uploads, isEmpty);
      expect(find.text('Upload a PDF, JPG or PNG file'), findsOneWidget);
    });

    testWidgets('a short reason is flagged and nothing is sent', (
      tester,
    ) async {
      final repository = FakeExpediteRepository();
      await pumpAt(tester, repository, ExpediteRoutes.newRequest);
      await fillForm(tester, reason: 'soon');

      await tester.tap(find.text('Send request'));
      await tester.pumpAndSettle();

      expect(repository.submitted, isEmpty);
      expect(find.textContaining('at least 10 characters'), findsOneWidget);
    });

    testWidgets('a refusal from the server is shown on the form', (
      tester,
    ) async {
      final repository = FakeExpediteRepository()
        ..submitError = const BookingFailure(
          'This date still has an open slot. Book it instead.',
          status: 409,
        );
      await pumpAt(tester, repository, ExpediteRoutes.newRequest);
      await fillForm(tester, reason: 'My flight leaves on this date.');

      await tester.tap(find.text('Send request'));
      await tester.pumpAndSettle();

      expect(find.text('Nothing was sent yet.'), findsOneWidget);
      expect(
        find.text('This date still has an open slot. Book it instead.'),
        findsOneWidget,
      );
    });
  });
}
