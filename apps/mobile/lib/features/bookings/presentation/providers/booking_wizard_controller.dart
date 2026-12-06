import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/features/bookings/data/booking_cart.dart';
import 'package:mobile/features/bookings/data/booking_failures.dart';
import 'package:mobile/features/bookings/data/booking_models.dart';
import 'package:mobile/features/bookings/data/bookings_repository.dart';
import 'package:mobile/features/bookings/data/form_answers.dart';
import 'package:mobile/features/bookings/data/idempotency_key.dart';
import 'package:mobile/features/bookings/data/manila_time.dart';
import 'package:mobile/features/bookings/presentation/providers/bookings_providers.dart';

/// The steps of the booking wizard, in order.
enum WizardStep { service, location, slot, cart, questions, review, done }

/// Where a load stands.
enum LoadPhase { idle, loading, ready, failed }

const Object _keep = Object();

/// Everything the booking wizard remembers between steps.
class BookingWizardState {
  const BookingWizardState({
    required this.month,
    required this.idempotencyKey,
    this.step = WizardStep.service,
    this.cart = const <CartItem>[],
    this.pickedService,
    this.pickedLocation,
    this.slot,
    this.checkoutProblem,
    this.forms = const <int, BookingForm?>{},
    this.formsPhase = LoadPhase.idle,
    this.answers = const <int, Map<String, Object?>>{},
    this.formErrors = const <int, Map<String, String>>{},
    this.formProblem,
    this.fileNames = const <String, String>{},
    this.policies = const <PolicySummary>[],
    this.policiesPhase = LoadPhase.idle,
    this.acceptedPolicyIds = const <int>{},
    this.reviewProblem,
    this.reviewProblemTitle,
    this.booking,
    this.submitting = false,
  });

  final WizardStep step;

  /// The Services chosen so far, in the order they were added.
  final List<CartItem> cart;

  /// The Service, location and slot being picked. They join the cart on "Add
  /// to booking".
  final BookableService? pickedService;
  final BookableLocation? pickedLocation;
  final SlotAvailability? slot;

  /// The Manila month shown on the date step, "YYYY-MM".
  final String month;

  /// Why the last confirm was refused, shown on the cart until the client acts.
  final String? checkoutProblem;

  /// The questionnaire of each Service in the cart (null: it has none).
  final Map<int, BookingForm?> forms;
  final LoadPhase formsPhase;

  /// The client's answers, per Service, then per question id.
  final Map<int, Map<String, Object?>> answers;

  /// Messages under the flagged questions, per Service, then per question id.
  final Map<int, Map<String, String>> formErrors;

  /// Why the server refused the answers, shown above the questions.
  final String? formProblem;

  /// The name of each uploaded file, by "serviceId:questionId".
  final Map<String, String> fileNames;

  /// The written policies for every Service in the cart.
  final List<PolicySummary> policies;
  final LoadPhase policiesPhase;

  /// The policy versions the client ticked on the review step.
  final Set<int> acceptedPolicyIds;

  /// Why confirming did not finish, shown on the review step.
  final String? reviewProblem;

  /// The heading above [reviewProblem], when it is more specific than "not
  /// confirmed yet" (RON-250: an active booking is in the way).
  final String? reviewProblemTitle;

  /// The Booking, once it is made.
  final Booking? booking;
  final bool submitting;

  /// One key per attempt, so a double tap or a retry cannot book twice.
  final String idempotencyKey;

  bool get editingCartItem =>
      pickedService != null &&
      cart.any((item) => item.serviceId == pickedService!.id);

  /// The cart items that have a questionnaire, with it.
  List<({CartItem item, BookingForm form})> get itemsWithForms => [
    for (final item in cart)
      if (forms[item.serviceId] != null)
        (item: item, form: forms[item.serviceId]!),
  ];

  /// The policies that must be ticked and are not yet.
  List<PolicySummary> get missingAcceptances => policies
      .where(
        (policy) =>
            policy.requiresAcceptance && !acceptedPolicyIds.contains(policy.id),
      )
      .toList();

  bool get canConfirm =>
      !submitting &&
      isCartReady(cart) &&
      formsPhase == LoadPhase.ready &&
      policiesPhase == LoadPhase.ready &&
      missingAcceptances.isEmpty;

  BookingWizardState copyWith({
    WizardStep? step,
    List<CartItem>? cart,
    Object? pickedService = _keep,
    Object? pickedLocation = _keep,
    Object? slot = _keep,
    String? month,
    Object? checkoutProblem = _keep,
    Map<int, BookingForm?>? forms,
    LoadPhase? formsPhase,
    Map<int, Map<String, Object?>>? answers,
    Map<int, Map<String, String>>? formErrors,
    Object? formProblem = _keep,
    Map<String, String>? fileNames,
    List<PolicySummary>? policies,
    LoadPhase? policiesPhase,
    Set<int>? acceptedPolicyIds,
    Object? reviewProblem = _keep,
    Object? reviewProblemTitle = _keep,
    Object? booking = _keep,
    bool? submitting,
    String? idempotencyKey,
  }) {
    return BookingWizardState(
      step: step ?? this.step,
      cart: cart ?? this.cart,
      pickedService: identical(pickedService, _keep)
          ? this.pickedService
          : pickedService as BookableService?,
      pickedLocation: identical(pickedLocation, _keep)
          ? this.pickedLocation
          : pickedLocation as BookableLocation?,
      slot: identical(slot, _keep) ? this.slot : slot as SlotAvailability?,
      month: month ?? this.month,
      checkoutProblem: identical(checkoutProblem, _keep)
          ? this.checkoutProblem
          : checkoutProblem as String?,
      forms: forms ?? this.forms,
      formsPhase: formsPhase ?? this.formsPhase,
      answers: answers ?? this.answers,
      formErrors: formErrors ?? this.formErrors,
      formProblem: identical(formProblem, _keep)
          ? this.formProblem
          : formProblem as String?,
      fileNames: fileNames ?? this.fileNames,
      policies: policies ?? this.policies,
      policiesPhase: policiesPhase ?? this.policiesPhase,
      acceptedPolicyIds: acceptedPolicyIds ?? this.acceptedPolicyIds,
      reviewProblem: identical(reviewProblem, _keep)
          ? this.reviewProblem
          : reviewProblem as String?,
      // A new (or cleared) problem drops the old heading unless one is given.
      reviewProblemTitle: identical(reviewProblemTitle, _keep)
          ? (identical(reviewProblem, _keep) ? this.reviewProblemTitle : null)
          : reviewProblemTitle as String?,
      booking: identical(booking, _keep) ? this.booking : booking as Booking?,
      submitting: submitting ?? this.submitting,
      idempotencyKey: idempotencyKey ?? this.idempotencyKey,
    );
  }
}

/// The booking wizard's rules (BKG-1, BKG-3, FRM-2, ADM-9), without any screen.
///
/// Pick a Service, a location and a date and time, and it goes into the cart.
/// Add more Services the same way. Then answer each questionnaire, review the
/// fees and the written policies, and confirm once: one Booking, one Reference
/// Number.
///
/// About retries: every attempt carries an idempotency key. Whenever the cart,
/// an answer or a tick changes, the key changes too, so a changed request is
/// never mistaken for the old one. When the connection drops while confirming,
/// the key is KEPT: the booking may have been made, and sending the same key
/// again returns that booking instead of making a second one.
class BookingWizardController extends Notifier<BookingWizardState> {
  @override
  BookingWizardState build() => _initial();

  BookingWizardState _initial() => BookingWizardState(
    month: manilaMonthOf(DateTime.now()),
    idempotencyKey: newIdempotencyKey(),
  );

  BookingsRepository get _repository => ref.read(bookingsRepositoryProvider);

  // Picking ---------------------------------------------------------------

  void goTo(WizardStep step) {
    state = state.copyWith(step: step);
  }

  /// The back button: one step back. Returns false when there is no step to go
  /// back to and the wizard should close instead.
  bool stepBack() {
    switch (state.step) {
      case WizardStep.service:
        if (state.cart.isEmpty) return false;
        goTo(WizardStep.cart);
        return true;
      case WizardStep.location:
        goTo(WizardStep.service);
        return true;
      case WizardStep.slot:
        goTo(state.editingCartItem ? WizardStep.cart : WizardStep.location);
        return true;
      case WizardStep.cart:
      case WizardStep.done:
        return false;
      case WizardStep.questions:
        goTo(WizardStep.cart);
        return true;
      case WizardStep.review:
        backFromReview();
        return true;
    }
  }

  void pickService(BookableService service) {
    state = state.copyWith(pickedService: service, slot: null);
  }

  void pickLocation(BookableLocation location) {
    state = state.copyWith(pickedLocation: location, slot: null);
  }

  void pickSlot(SlotAvailability? slot) {
    state = state.copyWith(slot: slot);
  }

  /// Shows another month on the date step. Months before this one are never
  /// offered.
  void shiftMonthBy(int delta) {
    final next = shiftMonth(state.month, delta);
    if (next.compareTo(manilaMonthOf(DateTime.now())) < 0) return;
    state = state.copyWith(month: next, slot: null);
  }

  /// Start picking a new Service for the cart.
  void addAnotherService() {
    state = state.copyWith(
      pickedService: null,
      pickedLocation: null,
      slot: null,
      step: WizardStep.service,
    );
  }

  /// Pick a new time for a Service already in the cart.
  void changeTime(CartItem item) {
    final chosen = item.slot;
    state = state.copyWith(
      pickedService: BookableService(
        id: item.serviceId,
        name: item.serviceName,
        categoryName: '',
        feeCentavos: item.feeCentavos,
      ),
      pickedLocation: BookableLocation(
        id: item.locationId,
        name: item.locationName,
        address: '',
      ),
      slot: null,
      month: chosen == null ? state.month : manilaMonthOf(chosen.startsAt),
      step: WizardStep.slot,
    );
  }

  /// The picked Service, location and slot join the cart (or replace its
  /// entry).
  void addToCart() {
    final service = state.pickedService;
    final location = state.pickedLocation;
    final slot = state.slot;
    if (service == null || location == null || slot == null) return;
    final cart = upsertCartItem(state.cart, _cartItem(service, location, slot));
    state = _cartChanged(cart).copyWith(
      pickedService: null,
      pickedLocation: null,
      slot: null,
      step: WizardStep.cart,
    );
  }

  CartItem _cartItem(
    BookableService service,
    BookableLocation location,
    SlotAvailability slot,
  ) {
    return CartItem(
      serviceId: service.id,
      serviceName: service.name,
      feeCentavos: service.feeCentavos,
      locationId: location.id,
      locationName: location.name,
      slot: slot,
    );
  }

  void removeFromCart(int serviceId) {
    state = _cartChanged(removeCartItem(state.cart, serviceId));
  }

  /// The cart changed: anything loaded or ticked for the old one is stale, and
  /// the request is a different one, so it gets a new key.
  BookingWizardState _cartChanged(List<CartItem> cart) {
    return state.copyWith(
      cart: cart,
      acceptedPolicyIds: const <int>{},
      checkoutProblem: null,
      reviewProblem: null,
      forms: const <int, BookingForm?>{},
      formsPhase: LoadPhase.idle,
      policies: const <PolicySummary>[],
      policiesPhase: LoadPhase.idle,
      idempotencyKey: newIdempotencyKey(),
    );
  }

  // Questions -------------------------------------------------------------

  /// From the cart: load every questionnaire, then show the questions, or go
  /// straight to the review when no Service in the cart has any.
  Future<void> continueFromCart() async {
    if (!isCartReady(state.cart)) return;
    state = state.copyWith(formProblem: null, step: WizardStep.questions);
    await _loadForms();
    if (!ref.mounted) return;
    if (state.step == WizardStep.questions &&
        state.formsPhase == LoadPhase.ready &&
        state.itemsWithForms.isEmpty) {
      await goToReview();
    }
  }

  Future<void> retryForms() => _loadForms();

  Future<void> _loadForms() async {
    final ids = [for (final item in state.cart) item.serviceId];
    state = state.copyWith(formsPhase: LoadPhase.loading);
    try {
      final loaded = await Future.wait(
        ids.map((id) => _repository.bookingForm(id)),
      );
      if (!ref.mounted) return;
      state = state.copyWith(
        forms: {for (var i = 0; i < ids.length; i++) ids[i]: loaded[i]},
        formsPhase: LoadPhase.ready,
      );
    } catch (_) {
      if (!ref.mounted) return;
      state = state.copyWith(formsPhase: LoadPhase.failed);
    }
  }

  /// One answer changed; its question is no longer flagged.
  void setAnswer(int serviceId, String fieldId, Object? value) {
    final forService = {...?state.answers[serviceId], fieldId: value};
    final errors = {...?state.formErrors[serviceId]}..remove(fieldId);
    state = state.copyWith(
      answers: {...state.answers, serviceId: forService},
      formErrors: {...state.formErrors, serviceId: errors},
      idempotencyKey: newIdempotencyKey(),
    );
  }

  /// A file answer: the answer holds the stored file's key.
  void setFileAnswer(
    int serviceId,
    String fieldId, {
    required String fileKey,
    required String fileName,
  }) {
    state = state.copyWith(
      fileNames: {...state.fileNames, '$serviceId:$fieldId': fileName},
    );
    setAnswer(serviceId, fieldId, fileKey);
  }

  void clearFileAnswer(int serviceId, String fieldId) {
    final names = {...state.fileNames}..remove('$serviceId:$fieldId');
    state = state.copyWith(fileNames: names);
    setAnswer(serviceId, fieldId, null);
  }

  /// Checks every questionnaire with the API's rules. Returns the answers to
  /// send, per Service, or null (flagging each invalid question) when any needs
  /// fixing or the questionnaires are not loaded.
  Map<int, CheckedForm>? _checkedForms() {
    if (state.formsPhase != LoadPhase.ready) return null;
    final checked = <int, CheckedForm>{};
    final errors = <int, Map<String, String>>{};
    for (final item in state.cart) {
      final form = state.forms[item.serviceId];
      if (form == null) continue;
      final result = checkFormAnswers(
        form.fields,
        state.answers[item.serviceId] ?? const <String, Object?>{},
      );
      final answers = result.answers;
      if (answers != null) {
        checked[item.serviceId] = CheckedForm(
          formTemplateId: form.formTemplateId,
          answers: answers,
        );
      } else {
        errors[item.serviceId] = result.fieldErrors;
      }
    }
    state = state.copyWith(formErrors: errors);
    return errors.isEmpty ? checked : null;
  }

  /// Returns false (with the questions flagged) when an answer needs fixing.
  Future<bool> continueFromQuestions() async {
    if (_checkedForms() == null) return false;
    state = state.copyWith(formProblem: null);
    await goToReview();
    return true;
  }

  // Review ----------------------------------------------------------------

  Future<void> goToReview() async {
    state = state.copyWith(
      step: WizardStep.review,
      reviewProblem: null,
      policiesPhase: LoadPhase.loading,
    );
    await _loadPolicies();
  }

  Future<void> retryPolicies() => _loadPolicies();

  /// Back from the review: to the questions, or the cart when there are none.
  void backFromReview() {
    state = state.copyWith(
      step: state.itemsWithForms.isEmpty
          ? WizardStep.cart
          : WizardStep.questions,
    );
  }

  Future<void> _loadPolicies() async {
    final ids = {for (final item in state.cart) item.serviceId}.toList();
    state = state.copyWith(policiesPhase: LoadPhase.loading);
    try {
      final perService = await Future.wait(
        ids.map((id) => _repository.bookingPolicies(id)),
      );
      if (!ref.mounted) return;
      // The same policy may apply to several Services: list it once.
      final byId = <int, PolicySummary>{};
      for (final list in perService) {
        for (final policy in list) {
          byId.putIfAbsent(policy.id, () => policy);
        }
      }
      state = state.copyWith(
        policies: byId.values.toList(),
        policiesPhase: LoadPhase.ready,
      );
    } catch (_) {
      if (!ref.mounted) return;
      state = state.copyWith(policiesPhase: LoadPhase.failed);
    }
  }

  void setPolicyAccepted(int policyId, bool accepted) {
    final next = {...state.acceptedPolicyIds};
    if (accepted) {
      next.add(policyId);
    } else {
      next.remove(policyId);
    }
    state = state.copyWith(
      acceptedPolicyIds: next,
      idempotencyKey: newIdempotencyKey(),
    );
  }

  // Confirming ------------------------------------------------------------

  /// Books every Service in the cart together.
  ///
  /// Returns the Booking, or null when nothing was booked; the state then says
  /// why (a slot to replace, answers to fix, or a message on the review step).
  Future<Booking?> confirm() async {
    if (state.submitting || !isCartReady(state.cart)) return null;
    final forms = _checkedForms();
    if (forms == null) {
      state = state.copyWith(step: WizardStep.questions);
      return null;
    }
    if (state.policiesPhase != LoadPhase.ready ||
        state.missingAcceptances.isNotEmpty) {
      return null;
    }

    final key = state.idempotencyKey;
    state = state.copyWith(submitting: true, reviewProblem: null);
    try {
      // Only versions still on screen are sent; a stale tick cannot count.
      final shown = {for (final policy in state.policies) policy.id};
      final accepted = state.acceptedPolicyIds.where(shown.contains).toList()
        ..sort();
      final created = await _repository.createBooking(
        items: checkoutItems(state.cart, forms),
        acceptedPolicyDocumentIds: accepted,
        idempotencyKey: key,
      );
      if (!ref.mounted) return created;
      state = state.copyWith(
        booking: created,
        step: WizardStep.done,
        submitting: false,
      );
      ref.invalidate(unpaidBookingProvider);
      ref.invalidate(slotAvailabilityProvider);
      return created;
    } on BookingNetworkFailure catch (failure) {
      // The booking may exist. Keep the key: a retry returns it, not a copy.
      if (!ref.mounted) return null;
      state = state.copyWith(submitting: false, reviewProblem: failure.message);
      return null;
    } on BookingFormFailure catch (failure) {
      if (!ref.mounted) return null;
      _refusedAnswers(failure);
      if (failure.formChanged) await _loadForms();
      return null;
    } on BookingSlotFailure catch (failure) {
      if (!ref.mounted) return null;
      // The slot named is taken or closed: that Service stays in the cart and
      // waits for a new time, and the others are kept.
      state = state.copyWith(
        cart: clearCartSlot(state.cart, failure.scheduleSlotId),
        checkoutProblem: failure.message,
        step: WizardStep.cart,
        submitting: false,
        acceptedPolicyIds: const <int>{},
        idempotencyKey: newIdempotencyKey(),
      );
      ref.invalidate(slotAvailabilityProvider);
      return null;
    } on BookingActiveFailure catch (failure) {
      // RON-250: one active booking per client. Nothing was booked; the cart
      // is kept, and the review step says which booking is in the way.
      if (!ref.mounted) return null;
      state = state.copyWith(
        submitting: false,
        reviewProblem: failure.message,
        reviewProblemTitle: failure.title,
        idempotencyKey: newIdempotencyKey(),
      );
      ref.invalidate(unpaidBookingProvider);
      return null;
    } on BookingFailure catch (failure) {
      // Another refusal (an unpaid booking, a policy that changed): nothing was
      // booked. Ask again for the policies, which may have changed.
      if (!ref.mounted) return null;
      state = state.copyWith(
        submitting: false,
        reviewProblem: failure.message,
        acceptedPolicyIds: const <int>{},
        idempotencyKey: newIdempotencyKey(),
      );
      ref.invalidate(unpaidBookingProvider);
      await _loadPolicies();
      return null;
    } catch (_) {
      if (!ref.mounted) return null;
      state = state.copyWith(
        submitting: false,
        reviewProblem: 'Something went wrong. Please try again.',
        idempotencyKey: newIdempotencyKey(),
      );
      return null;
    }
  }

  /// The server refused a Service's answers: back to the questions, with its
  /// flags.
  void _refusedAnswers(BookingFormFailure failure) {
    var serviceId = failure.serviceId;
    if (serviceId == null && failure.scheduleSlotId != null) {
      for (final item in state.cart) {
        if (item.slot?.id == failure.scheduleSlotId) serviceId = item.serviceId;
      }
    }
    state = state.copyWith(
      submitting: false,
      step: WizardStep.questions,
      formProblem: failure.message,
      formErrors: serviceId != null && failure.fieldErrors.isNotEmpty
          ? {serviceId: failure.fieldErrors}
          : state.formErrors,
      acceptedPolicyIds: const <int>{},
      idempotencyKey: newIdempotencyKey(),
    );
  }

  /// The Booking changed after it was made (an item was rescheduled): show the
  /// new schedule on the confirmation.
  void replaceBooking(Booking updated) {
    state = state.copyWith(booking: updated);
  }

  /// Back to an empty wizard, for another booking.
  void startOver() {
    state = _initial();
  }
}

/// The booking wizard's state. Leaving the screen discards it.
final bookingWizardProvider =
    NotifierProvider.autoDispose<BookingWizardController, BookingWizardState>(
      BookingWizardController.new,
    );
