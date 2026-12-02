import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/bookings/data/booking_cart.dart';
import 'package:mobile/features/bookings/data/booking_failures.dart';
import 'package:mobile/features/bookings/data/booking_models.dart';
import 'package:mobile/features/bookings/data/bookings_repository.dart';
import 'package:mobile/features/bookings/presentation/providers/booking_wizard_controller.dart';
import 'package:mobile/features/bookings/presentation/providers/bookings_providers.dart';

class FakeRepository extends BookingsRepository {
  FakeRepository() : super(Dio());

  final Map<int, BookingForm?> forms = {};
  final Map<int, List<PolicySummary>> policies = {};
  final List<Map<String, Object?>> createCalls = [];

  /// What the next createBooking does. Throws or returns.
  Future<Booking> Function(String key)? onCreate;

  @override
  Future<BookingForm?> bookingForm(int serviceId) async => forms[serviceId];

  @override
  Future<List<PolicySummary>> bookingPolicies(int serviceId) async =>
      policies[serviceId] ?? const [];

  @override
  Future<Booking> createBooking({
    required List<CheckoutItem> items,
    required List<int> acceptedPolicyDocumentIds,
    required String idempotencyKey,
  }) {
    createCalls.add({
      'items': [for (final item in items) item.toJson()],
      'accepted': acceptedPolicyDocumentIds,
      'key': idempotencyKey,
    });
    return onCreate!(idempotencyKey);
  }

  @override
  Future<Booking?> unpaidBooking() async => null;
}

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

SlotAvailability slot(int id) => SlotAvailability(
  id: id,
  startsAt: DateTime.utc(2030, 1, 2, 0),
  endsAt: DateTime.utc(2030, 1, 2, 2),
  remainingCapacity: 3,
  isAvailable: true,
);

Booking bookingFor(List<int> slotIds) => Booking(
  id: 41,
  referenceNumber: 'BOQ-2026-000041',
  status: 'pending_payment',
  totalCentavos: 170000,
  holdExpiresAt: DateTime.utc(2030, 1, 1, 10),
  payOnsite: false,
  items: [
    for (final id in slotIds)
      BookingItem(
        id: id,
        serviceId: id,
        serviceName: 'Service $id',
        locationId: 2,
        locationName: 'Manila',
        scheduleSlotId: id,
        startsAt: DateTime.utc(2030, 1, 2, 0),
        endsAt: DateTime.utc(2030, 1, 2, 2),
        feeCentavos: 50000,
        rescheduleCount: 0,
        status: 'booked',
      ),
  ],
);

BookingForm questionnaire() => const BookingForm(
  serviceId: 3,
  formTemplateId: 8,
  version: 1,
  fields: [
    FormFieldDef(
      id: 11,
      type: 'text',
      label: 'Destination',
      isRequired: true,
      options: [],
      position: 1,
    ),
  ],
);

const termsPolicy = PolicySummary(
  id: 9,
  title: 'Cancellation',
  body: 'Terms.',
  requiresAcceptance: true,
);

void main() {
  late FakeRepository repository;
  late ProviderContainer container;

  BookingWizardController controller() =>
      container.read(bookingWizardProvider.notifier);
  BookingWizardState state() => container.read(bookingWizardProvider);

  setUp(() {
    repository = FakeRepository();
    container = ProviderContainer(
      overrides: [bookingsRepositoryProvider.overrideWithValue(repository)],
    );
    // Keeps the wizard alive between reads.
    container.listen(bookingWizardProvider, (_, _) {});
  });

  tearDown(() => container.dispose());

  void addToCart(BookableService service, int slotId) {
    controller()
      ..pickService(service)
      ..pickLocation(manila)
      ..pickSlot(slot(slotId))
      ..addToCart();
  }

  group('the cart', () {
    test('a picked Service, location and slot join the cart', () {
      addToCart(physicalExam, 10);

      expect(state().step, WizardStep.cart);
      expect(state().cart.single.serviceName, 'Physical Examination');
      expect(state().cart.single.slot?.id, 10);
      expect(state().pickedService, isNull);
      expect(state().slot, isNull);
    });

    test('picking another slot for the same Service replaces it', () {
      addToCart(physicalExam, 10);
      controller().changeTime(state().cart.single);
      expect(state().step, WizardStep.slot);
      expect(state().editingCartItem, isTrue);

      controller()
        ..pickSlot(slot(11))
        ..addToCart();

      expect(state().cart.length, 1);
      expect(state().cart.single.slot?.id, 11);
    });

    test('two Services make a cart of two, with a total', () {
      addToCart(physicalExam, 10);
      controller().addAnotherService();
      expect(state().step, WizardStep.service);
      addToCart(yellowCard, 20);

      expect(state().cart.map((item) => item.serviceId), [3, 4]);
      expect(cartTotalCentavos(state().cart), 170000);
      expect(isCartReady(state().cart), isTrue);
    });

    test('removing a Service empties the cart', () {
      addToCart(physicalExam, 10);
      controller().removeFromCart(3);
      expect(state().cart, isEmpty);
    });

    test('earlier months are never offered', () {
      final before = state().month;
      controller().shiftMonthBy(-1);
      expect(state().month, before);
      controller().shiftMonthBy(1);
      expect(state().month, isNot(before));
    });
  });

  group('questions and policies', () {
    test(
      'with no questionnaire the wizard goes straight to the review',
      () async {
        repository.policies[3] = [termsPolicy];
        addToCart(physicalExam, 10);

        await controller().continueFromCart();

        expect(state().step, WizardStep.review);
        expect(state().policies.single.id, 9);
        expect(state().canConfirm, isFalse, reason: 'the term is not ticked');
      },
    );

    test('with a questionnaire the questions come first', () async {
      repository.forms[3] = questionnaire();
      addToCart(physicalExam, 10);

      await controller().continueFromCart();

      expect(state().step, WizardStep.questions);
      expect(state().formsPhase, LoadPhase.ready);
      expect(state().itemsWithForms.single.form.formTemplateId, 8);
    });

    test('an unanswered required question flags it and stays', () async {
      repository.forms[3] = questionnaire();
      addToCart(physicalExam, 10);
      await controller().continueFromCart();

      final moved = await controller().continueFromQuestions();

      expect(moved, isFalse);
      expect(state().step, WizardStep.questions);
      expect(state().formErrors[3]?['11'], 'This question is required');
    });

    test('answering clears the flag and lets the client on', () async {
      repository.forms[3] = questionnaire();
      addToCart(physicalExam, 10);
      await controller().continueFromCart();
      await controller().continueFromQuestions();

      controller().setAnswer(3, '11', 'Japan');
      expect(state().formErrors[3]?['11'], isNull);

      final moved = await controller().continueFromQuestions();
      expect(moved, isTrue);
      expect(state().step, WizardStep.review);
    });

    test('a policy shared by two Services is listed once', () async {
      repository.policies[3] = [termsPolicy];
      repository.policies[4] = [termsPolicy];
      addToCart(physicalExam, 10);
      controller().addAnotherService();
      addToCart(yellowCard, 20);

      await controller().continueFromCart();

      expect(state().policies.length, 1);
    });

    test('every policy that needs acceptance must be ticked', () async {
      repository.policies[3] = [termsPolicy];
      addToCart(physicalExam, 10);
      await controller().continueFromCart();

      expect(state().missingAcceptances.single.id, 9);
      controller().setPolicyAccepted(9, true);
      expect(state().missingAcceptances, isEmpty);
      expect(state().canConfirm, isTrue);
      controller().setPolicyAccepted(9, false);
      expect(state().canConfirm, isFalse);
    });
  });

  group('confirming', () {
    Future<void> readyToConfirm() async {
      repository.policies[3] = [termsPolicy];
      addToCart(physicalExam, 10);
      await controller().continueFromCart();
      controller().setPolicyAccepted(9, true);
    }

    test('books the cart and shows the confirmation', () async {
      await readyToConfirm();
      repository.onCreate = (_) async => bookingFor([10]);

      final booking = await controller().confirm();

      expect(booking?.referenceNumber, 'BOQ-2026-000041');
      expect(state().step, WizardStep.done);
      expect(state().booking?.id, 41);
      expect(repository.createCalls.single['accepted'], [9]);
      expect(repository.createCalls.single['items'], [
        {'scheduleSlotId': 10},
      ]);
    });

    test('the answers go with their Service', () async {
      repository.forms[3] = questionnaire();
      repository.policies[3] = [termsPolicy];
      addToCart(physicalExam, 10);
      await controller().continueFromCart();
      controller().setAnswer(3, '11', ' Japan ');
      await controller().continueFromQuestions();
      controller().setPolicyAccepted(9, true);
      repository.onCreate = (_) async => bookingFor([10]);

      await controller().confirm();

      expect(repository.createCalls.single['items'], [
        {
          'scheduleSlotId': 10,
          'form': {
            'formTemplateId': 8,
            'answers': {'11': 'Japan'},
          },
        },
      ]);
    });

    test(
      'a lost connection keeps the key, so a retry cannot book twice',
      () async {
        await readyToConfirm();
        final key = state().idempotencyKey;
        repository.onCreate = (_) async => throw const BookingNetworkFailure();

        final first = await controller().confirm();

        expect(first, isNull);
        expect(state().step, WizardStep.review);
        expect(state().submitting, isFalse);
        expect(state().reviewProblem, contains('connection was lost'));
        expect(state().idempotencyKey, key);

        repository.onCreate = (_) async => bookingFor([10]);
        final second = await controller().confirm();

        expect(second, isNotNull);
        expect(repository.createCalls.map((call) => call['key']), [key, key]);
      },
    );

    test('a refusal gets a new key and shows the server text', () async {
      await readyToConfirm();
      final key = state().idempotencyKey;
      repository.onCreate = (_) async => throw const BookingFailure(
        'You already have a booking awaiting payment (BOQ-1). '
        'Pay or cancel it before booking again.',
        status: 409,
      );

      await controller().confirm();

      expect(state().step, WizardStep.review);
      expect(state().reviewProblem, startsWith('You already have a booking'));
      expect(state().idempotencyKey, isNot(key));
      expect(state().acceptedPolicyIds, isEmpty);
    });

    test(
      'a full slot clears that Service\'s time and keeps the rest',
      () async {
        repository.policies[3] = [termsPolicy];
        addToCart(physicalExam, 10);
        controller().addAnotherService();
        addToCart(yellowCard, 20);
        await controller().continueFromCart();
        controller().setPolicyAccepted(9, true);
        repository.onCreate = (_) async => throw const BookingSlotFailure(
          'The slot you chose for Yellow Card is full. '
          'Choose a new slot for it.',
          status: 409,
          scheduleSlotId: 20,
        );

        await controller().confirm();

        expect(state().step, WizardStep.cart);
        expect(state().checkoutProblem, contains('is full'));
        expect(state().cart[0].slot?.id, 10);
        expect(state().cart[1].slot, isNull);
        expect(isCartReady(state().cart), isFalse);
      },
    );

    test(
      'refused answers send the client back to the flagged questions',
      () async {
        repository.forms[3] = questionnaire();
        repository.policies[3] = [termsPolicy];
        addToCart(physicalExam, 10);
        await controller().continueFromCart();
        controller().setAnswer(3, '11', 'Japan');
        await controller().continueFromQuestions();
        controller().setPolicyAccepted(9, true);
        repository.onCreate = (_) async => throw const BookingFormFailure(
          'Some answers need fixing',
          status: 400,
          scheduleSlotId: 10,
          fieldErrors: {'11': 'Enter text'},
        );

        await controller().confirm();

        expect(state().step, WizardStep.questions);
        expect(state().formProblem, 'Some answers need fixing');
        expect(state().formErrors[3]?['11'], 'Enter text');
        expect(state().cart.single.slot?.id, 10, reason: 'the slot is kept');
      },
    );

    test('a second tap while booking is ignored', () async {
      await readyToConfirm();
      repository.onCreate = (_) async {
        await Future<void>.delayed(const Duration(milliseconds: 20));
        return bookingFor([10]);
      };

      final first = controller().confirm();
      final second = await controller().confirm();
      await first;

      expect(second, isNull);
      expect(repository.createCalls.length, 1);
    });

    test('changing the cart changes the key', () async {
      await readyToConfirm();
      final key = state().idempotencyKey;

      controller().removeFromCart(3);

      expect(state().idempotencyKey, isNot(key));
    });

    test('nothing is sent until the terms are ticked', () async {
      repository.policies[3] = [termsPolicy];
      addToCart(physicalExam, 10);
      await controller().continueFromCart();
      repository.onCreate = (_) async => bookingFor([10]);

      final booking = await controller().confirm();

      expect(booking, isNull);
      expect(repository.createCalls, isEmpty);
    });
  });

  test('start over empties the wizard', () async {
    addToCart(physicalExam, 10);
    controller().startOver();
    expect(state().cart, isEmpty);
    expect(state().step, WizardStep.service);
    expect(state().booking, isNull);
  });
}
