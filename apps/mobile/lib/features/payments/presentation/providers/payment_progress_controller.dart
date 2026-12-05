import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/features/bookings/data/booking_failures.dart';
import 'package:mobile/features/bookings/presentation/providers/bookings_providers.dart';
import 'package:mobile/features/payments/data/payment_models.dart';
import 'package:mobile/features/payments/presentation/providers/payments_providers.dart';

/// How often the app asks the server about a payment that is not settled yet.
const Duration kPaymentPollEvery = Duration(seconds: 3);

/// How many times it asks before it stops and offers "Check again": two
/// minutes, the same as the web app.
const int kPaymentMaxChecks = 40;

/// Waits between two checks. Tests replace it so they do not really wait.
final paymentPollDelayProvider = Provider<Future<void> Function(Duration)>(
  (ref) =>
      (duration) => Future<void>.delayed(duration),
);

const Object _keep = Object();

class PaymentProgressState {
  const PaymentProgressState({
    this.paymentId,
    this.payment,
    this.checking = false,
    this.timedOut = false,
    this.problem,
  });

  final int? paymentId;

  /// The server's last answer, or null before the first one.
  final PaymentStatus? payment;

  /// Whether the app is still asking.
  final bool checking;

  /// The checks ran out while the payment was still not settled.
  final bool timedOut;

  /// Why the last check failed, or null.
  final String? problem;

  /// The server has given a final word: paid, not completed, or refunded.
  bool get settled =>
      payment != null && payment!.outcome != PaymentOutcome.waiting;

  PaymentProgressState copyWith({
    Object? payment = _keep,
    bool? checking,
    bool? timedOut,
    Object? problem = _keep,
  }) {
    return PaymentProgressState(
      paymentId: paymentId,
      payment: identical(payment, _keep)
          ? this.payment
          : payment as PaymentStatus?,
      checking: checking ?? this.checking,
      timedOut: timedOut ?? this.timedOut,
      problem: identical(problem, _keep) ? this.problem : problem as String?,
    );
  }
}

/// Asks the server how a payment is going until it is settled.
///
/// This only READS. Coming back from the provider's page, closing the browser,
/// or opening a link proves nothing about the payment: the booking is paid only
/// when the server says the payment `succeeded`, after the provider's signed
/// notification reached it (Flow C).
class PaymentProgressController extends Notifier<PaymentProgressState> {
  /// Which round of asking is current. Starting another makes the old one stop.
  int _round = 0;

  @override
  PaymentProgressState build() => const PaymentProgressState();

  /// Starts asking about [paymentId].
  Future<void> begin(int paymentId) {
    state = PaymentProgressState(paymentId: paymentId, checking: true);
    return _ask(paymentId);
  }

  /// Asks again from the start of a fresh two minutes ("Check again").
  Future<void> checkAgain() {
    final id = state.paymentId;
    if (id == null) return Future<void>.value();
    state = state.copyWith(checking: true, timedOut: false, problem: null);
    return _ask(id);
  }

  /// Asks again right away when the client comes back to the app, unless the
  /// server has already settled the payment.
  Future<void> refreshIfUnsettled() {
    if (state.paymentId == null || state.settled) return Future<void>.value();
    return checkAgain();
  }

  bool _current(int round) => ref.mounted && round == _round;

  Future<void> _ask(int paymentId) async {
    final round = ++_round;
    final repository = ref.read(paymentsRepositoryProvider);
    final wait = ref.read(paymentPollDelayProvider);

    for (var check = 0; check < kPaymentMaxChecks; check++) {
      try {
        final payment = await repository.paymentStatus(paymentId);
        if (!_current(round)) return;
        final waiting = payment.outcome == PaymentOutcome.waiting;
        state = state.copyWith(
          payment: payment,
          checking: waiting,
          problem: null,
        );
        if (!waiting) {
          // The booking is no longer awaiting payment: refresh Home.
          if (payment.isPaid) ref.invalidate(unpaidBookingProvider);
          return;
        }
      } on BookingFailure catch (failure) {
        if (!_current(round)) return;
        final status = failure.status;
        if (status != null && status >= 400 && status < 500) {
          // Not found, not allowed, signed out: asking again will not help.
          state = state.copyWith(checking: false, problem: failure.message);
          return;
        }
        // A dropped connection or a server hiccup: keep trying.
        state = state.copyWith(problem: failure.message);
      }
      await wait(kPaymentPollEvery);
      if (!_current(round)) return;
    }

    if (_current(round)) {
      state = state.copyWith(checking: false, timedOut: true);
    }
  }
}

/// The payment screen's progress. Leaving the screen discards it and stops the
/// asking.
final paymentProgressProvider =
    NotifierProvider.autoDispose<
      PaymentProgressController,
      PaymentProgressState
    >(PaymentProgressController.new);

/// Payments whose checkout the client left before reaching the return page
/// (closed the in-app browser). The return screen then says "not paid yet"
/// with a retry, instead of "confirming", while it keeps checking in case the
/// payment did go through in another app.
class CheckoutLeftEarly extends Notifier<Set<int>> {
  @override
  Set<int> build() => const <int>{};

  void mark(int paymentId) => state = {...state, paymentId};
}

final checkoutLeftEarlyProvider = NotifierProvider<CheckoutLeftEarly, Set<int>>(
  CheckoutLeftEarly.new,
);
