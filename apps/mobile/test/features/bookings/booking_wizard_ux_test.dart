import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/bookings/data/booking_cart.dart';
import 'package:mobile/features/bookings/data/booking_failures.dart';
import 'package:mobile/features/bookings/data/booking_format.dart';
import 'package:mobile/features/bookings/data/booking_models.dart';
import 'package:mobile/features/bookings/data/bookings_repository.dart';
import 'package:mobile/features/bookings/presentation/providers/booking_wizard_controller.dart';
import 'package:mobile/features/bookings/presentation/providers/bookings_providers.dart';
import 'package:mobile/features/bookings/presentation/widgets/steps/done_step.dart';
import 'package:mobile/features/bookings/presentation/widgets/steps/review_step.dart';
import 'package:mobile/features/bookings/presentation/widgets/steps/slot_step.dart';
import 'package:mobile/features/bookings/presentation/widgets/wizard_common.dart';

const physicalExam = BookableService(
  id: 3,
  name: 'Physical Examination',
  categoryName: 'Medical',
  feeCentavos: 50000,
);
const yellowCard = BookableService(
  id: 4,
  name: 'Yellow Card',
  categoryName: 'Certificates',
  feeCentavos: 120000,
);
const manila = BookableLocation(id: 2, name: 'Manila', address: 'Port Area');

SlotAvailability slotOf(
  int id, {
  int remaining = 3,
  bool available = true,
  int hour = 0,
}) => SlotAvailability(
  id: id,
  startsAt: DateTime.utc(2030, 1, 2, hour),
  endsAt: DateTime.utc(2030, 1, 2, hour + 2),
  remainingCapacity: remaining,
  isAvailable: available,
);

/// The server's answer to creating a booking: one item per slot sent, each
/// at the fee the server charges, and the server's own total.
class WizardRepository extends BookingsRepository {
  WizardRepository() : super(Dio());

  final List<int> onsite = [];
  late Booking created;

  /// When set, creating a booking is refused with it.
  BookingFailure? refusal;

  @override
  Future<BookingForm?> bookingForm(int serviceId) async => null;

  @override
  Future<List<PolicySummary>> bookingPolicies(int serviceId) async => const [];

  @override
  Future<Booking?> unpaidBooking() async => null;

  @override
  Future<Booking> createBooking({
    required List<CheckoutItem> items,
    required List<int> acceptedPolicyDocumentIds,
    required String idempotencyKey,
  }) async {
    final refused = refusal;
    if (refused != null) throw refused;
    final fees = {10: 50000, 20: 120000};
    final bookingItems = [
      for (final item in items)
        BookingItem(
          id: item.scheduleSlotId,
          serviceId: item.scheduleSlotId == 10 ? 3 : 4,
          serviceName: item.scheduleSlotId == 10
              ? 'Physical Examination'
              : 'Yellow Card',
          locationId: 2,
          locationName: 'Manila',
          scheduleSlotId: item.scheduleSlotId,
          startsAt: DateTime.utc(2030, 1, 2),
          endsAt: DateTime.utc(2030, 1, 2, 2),
          feeCentavos: fees[item.scheduleSlotId]!,
          rescheduleCount: 0,
          status: 'booked',
        ),
    ];
    created = Booking(
      id: 41,
      referenceNumber: 'QSPS-261206-AB12CD',
      status: 'pending_payment',
      totalCentavos: bookingItems.fold(0, (sum, i) => sum + i.feeCentavos),
      holdExpiresAt: DateTime.utc(2030, 1, 1, 10),
      payOnsite: false,
      items: bookingItems,
    );
    return created;
  }

  @override
  Future<Booking> payOnsite(int bookingId) async {
    onsite.add(bookingId);
    return Booking(
      id: created.id,
      referenceNumber: created.referenceNumber,
      status: created.status,
      totalCentavos: created.totalCentavos,
      holdExpiresAt: null,
      payOnsite: true,
      items: created.items,
    );
  }
}

/// The total shown by the [BookingFeeLines] with [key].
String totalShown(WidgetTester tester, Key key) {
  final lines = tester.widget<BookingFeeLines>(find.byKey(key));
  return formatPesos(lines.totalCentavos);
}

void main() {
  group('slot picker', () {
    Future<List<int>> pumpPicker(
      WidgetTester tester,
      List<SlotAvailability> slots, {
      VoidCallback? onNextMonth,
    }) async {
      final picked = <int>[];
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: SingleChildScrollView(
              child: SlotPicker(
                slots: slots,
                emptyText: 'No schedule this month.',
                selectedId: null,
                onPick: (slot) => picked.add(slot.id),
                onNextMonth: onNextMonth,
              ),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      return picked;
    }

    testWidgets('full and closed slots are marked and cannot be picked', (
      tester,
    ) async {
      final picked = await pumpPicker(tester, [
        slotOf(1, remaining: 2),
        slotOf(2, remaining: 0, available: false, hour: 3),
        slotOf(3, remaining: 4, available: false, hour: 6),
      ]);

      expect(find.text('2 places left'), findsOneWidget);
      expect(find.text('Full'), findsOneWidget);
      expect(find.text('Closed'), findsOneWidget);
      expect(find.byIcon(Icons.block), findsOneWidget);
      expect(find.byIcon(Icons.lock_outline), findsOneWidget);

      await tester.tap(find.byKey(const ValueKey('slot-2')));
      await tester.tap(find.byKey(const ValueKey('slot-3')));
      await tester.pump();
      expect(picked, isEmpty);

      await tester.tap(find.byKey(const ValueKey('slot-1')));
      await tester.pump();
      expect(picked, [1]);
    });

    testWidgets('screen readers hear that a full slot cannot be picked', (
      tester,
    ) async {
      final handle = tester.ensureSemantics();
      await pumpPicker(tester, [slotOf(2, remaining: 0, available: false)]);

      expect(
        find.bySemanticsLabel(RegExp(r'Full, cannot be picked$')),
        findsOneWidget,
      );
      handle.dispose();
    });

    testWidgets('struck-through time on a full slot, not on an open one', (
      tester,
    ) async {
      await pumpPicker(tester, [
        slotOf(1),
        slotOf(2, remaining: 0, available: false, hour: 3),
      ]);

      TextDecoration? decorationOf(Key key) => tester
          .widget<Text>(
            find
                .descendant(of: find.byKey(key), matching: find.byType(Text))
                .first,
          )
          .style
          ?.decoration;

      expect(
        decorationOf(const ValueKey('slot-1')),
        isNot(TextDecoration.lineThrough),
      );
      expect(
        decorationOf(const ValueKey('slot-2')),
        TextDecoration.lineThrough,
      );
    });

    testWidgets('a day with no open time says it is fully booked', (
      tester,
    ) async {
      await pumpPicker(tester, [slotOf(2, remaining: 0, available: false)]);
      expect(find.text('Fully booked'), findsOneWidget);
    });

    testWidgets('an empty month offers the next one', (tester) async {
      var next = 0;
      await pumpPicker(tester, const [], onNextMonth: () => next++);

      expect(find.text('No times this month'), findsOneWidget);
      expect(find.text('No schedule this month.'), findsOneWidget);
      await tester.tap(find.text('Show next month'));
      expect(next, 1);
    });
  });

  group('searchable pickers', () {
    Future<void> pumpList(WidgetTester tester, int count) async {
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: SingleChildScrollView(
              child: SearchableChoices<String>(
                items: [for (var i = 1; i <= count; i++) 'Service $i'],
                searchLabel: 'Search services',
                matches: (item, query) => item.toLowerCase().contains(query),
                itemBuilder: (context, item) => Text(item),
              ),
            ),
          ),
        ),
      );
    }

    testWidgets('a short list has no search box', (tester) async {
      await pumpList(tester, 3);
      expect(find.text('Search services'), findsNothing);
    });

    testWidgets('a long list can be narrowed by typing', (tester) async {
      await pumpList(tester, 12);
      expect(find.text('Search services'), findsOneWidget);

      await tester.enterText(find.byType(TextField), 'service 1');
      await tester.pump();
      // Service 1, 10, 11, 12.
      expect(find.textContaining('Service 1'), findsNWidgets(4));
      expect(find.text('Service 5'), findsNothing);

      await tester.enterText(find.byType(TextField), 'nothing like this');
      await tester.pump();
      expect(find.text('Nothing matches your search.'), findsOneWidget);
    });
  });

  group('review and done', () {
    late WizardRepository repository;
    late ProviderContainer container;

    BookingWizardController controller() =>
        container.read(bookingWizardProvider.notifier);

    setUp(() {
      repository = WizardRepository();
      container = ProviderContainer(
        overrides: [bookingsRepositoryProvider.overrideWithValue(repository)],
      );
      container.listen(bookingWizardProvider, (_, _) {});
    });

    tearDown(() => container.dispose());

    Future<void> pumpStep(WidgetTester tester, Widget step) async {
      tester.view.physicalSize = const Size(800, 3000);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      await tester.pumpWidget(
        UncontrolledProviderScope(
          container: container,
          child: MaterialApp(
            home: Scaffold(body: SingleChildScrollView(child: step)),
          ),
        ),
      );
      await tester.pumpAndSettle();
    }

    Future<void> twoServicesToReview() async {
      controller()
        ..pickService(physicalExam)
        ..pickLocation(manila)
        ..pickSlot(slotOf(10))
        ..addToCart()
        ..addAnotherService()
        ..pickService(yellowCard)
        ..pickLocation(manila)
        ..pickSlot(slotOf(20))
        ..addToCart();
      await controller().continueFromCart();
      expect(container.read(bookingWizardProvider).step, WizardStep.review);
    }

    testWidgets(
      'the total on the review matches the booking the server made, which is '
      'the total the receipt carries before any convenience fee',
      (tester) async {
        await twoServicesToReview();
        await pumpStep(tester, const ReviewStep());

        final reviewTotal = totalShown(
          tester,
          const ValueKey('review-fee-lines'),
        );
        expect(reviewTotal, '₱1,700.00');
        expect(
          reviewTotal,
          formatPesos(
            cartTotalCentavos(container.read(bookingWizardProvider).cart),
          ),
        );
        expect(find.text(kReviewFeeNote), findsOneWidget);

        await controller().confirm();
        await pumpStep(tester, const DoneStep());

        expect(
          totalShown(tester, const ValueKey('done-fee-lines')),
          reviewTotal,
        );
        expect(formatPesos(repository.created.totalCentavos), reviewTotal);
      },
    );

    // RON-250 (R232): one active booking per client.
    testWidgets('an active booking in the way is named on the review', (
      tester,
    ) async {
      await twoServicesToReview();
      repository.refusal = bookingFailureFromBody(409, {
        'defined': true,
        'code': 'ACTIVE_BOOKING_EXISTS',
        'status': 409,
        'message':
            'You already have an upcoming appointment (QSPS-261110-PAID01). '
            'You can book again after it is completed or its date has passed.',
        'data': {
          'bookingId': 15,
          'referenceNumber': 'QSPS-261110-PAID01',
          'reason': 'upcoming',
        },
      });

      await controller().confirm();
      await pumpStep(tester, const ReviewStep());

      expect(container.read(bookingWizardProvider).step, WizardStep.review);
      expect(find.text('You have an upcoming appointment.'), findsOneWidget);
      expect(
        find.textContaining('upcoming appointment (QSPS-261110-PAID01)'),
        findsOneWidget,
      );
      // The cart is kept.
      expect(container.read(bookingWizardProvider).cart, hasLength(2));
    });

    testWidgets('an unpaid booking in the way says it awaits payment', (
      tester,
    ) async {
      await twoServicesToReview();
      repository.refusal = const BookingActiveFailure(
        'You already have a booking awaiting payment (QSPS-261116-ZZ99ZZ). '
        'Pay or cancel it before booking again.',
        status: 409,
        bookingId: 12,
        referenceNumber: 'QSPS-261116-ZZ99ZZ',
        reason: 'unpaid',
      );

      await controller().confirm();
      await pumpStep(tester, const ReviewStep());

      expect(find.text('You have a booking awaiting payment.'), findsOneWidget);
      expect(find.textContaining('Pay or cancel it'), findsOneWidget);
    });

    testWidgets('the review has edit links back to the services', (
      tester,
    ) async {
      await twoServicesToReview();
      await pumpStep(tester, const ReviewStep());

      await tester.tap(find.text('Edit services'));
      await tester.pump();
      expect(container.read(bookingWizardProvider).step, WizardStep.cart);
    });

    testWidgets('the done screen shows the reference, its QR and next steps', (
      tester,
    ) async {
      await twoServicesToReview();
      await controller().confirm();
      await pumpStep(tester, const DoneStep());

      expect(find.text('Your slots are reserved'), findsOneWidget);
      expect(find.text('QSPS-261206-AB12CD'), findsOneWidget);
      expect(
        find.byKey(const ValueKey('qr:QSPS-261206-AB12CD')),
        findsOneWidget,
      );
      expect(find.text('Next steps'), findsOneWidget);
      expect(find.textContaining('Pay ₱1,700.00 by'), findsOneWidget);
      expect(find.text('Pay now'), findsOneWidget);
      expect(find.text('Pay at the BOQ cashier'), findsOneWidget);
    });

    testWidgets('choosing the cashier marks the booking to pay on site', (
      tester,
    ) async {
      await twoServicesToReview();
      await controller().confirm();
      await pumpStep(tester, const DoneStep());

      await tester.tap(find.text('Pay at the BOQ cashier'));
      await tester.pumpAndSettle();
      await tester.tap(
        find.descendant(
          of: find.byType(Dialog),
          matching: find.text('Pay at the cashier'),
        ),
      );
      await tester.pumpAndSettle();

      expect(repository.onsite, [41]);
      expect(find.text('Pay now'), findsNothing);
      expect(
        find.textContaining('at the BOQ cashier when you arrive'),
        findsOneWidget,
      );
    });
  });
}
