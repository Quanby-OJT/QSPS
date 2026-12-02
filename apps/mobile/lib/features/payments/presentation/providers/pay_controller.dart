import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/features/bookings/data/booking_failures.dart';
import 'package:mobile/features/bookings/data/booking_models.dart';
import 'package:mobile/features/bookings/data/idempotency_key.dart';
import 'package:mobile/features/payments/data/payment_failures.dart';
import 'package:mobile/features/payments/data/payment_models.dart';
import 'package:mobile/features/payments/presentation/providers/payments_providers.dart';

/// Which booking is being paid. Only the number is needed to ask the server
/// for its channels; the rest is shown on the screen when it is known.
class PayArgs {
  const PayArgs({
    required this.bookingId,
    this.referenceNumber,
    this.holdExpiresAt,
  });

  factory PayArgs.forBooking(Booking booking) => PayArgs(
    bookingId: booking.id,
    referenceNumber: booking.referenceNumber,
    holdExpiresAt: booking.holdExpiresAt,
  );

  final int bookingId;
  final String? referenceNumber;

  /// When an unpaid booking's places are released, or null.
  final DateTime? holdExpiresAt;
}

/// A started payment, ready to open in the in-app browser.
class CheckoutArgs {
  const CheckoutArgs({required this.paymentId, required this.checkoutUrl});

  final int paymentId;
  final Uri checkoutUrl;
}

const Object _keep = Object();

class PayState {
  const PayState({
    required this.idempotencyKey,
    this.channelCode,
    this.submitting = false,
    this.problem,
  });

  /// The channel picked, or null.
  final String? channelCode;
  final bool submitting;

  /// Why the last try did not start a payment.
  final String? problem;

  /// One key per attempt, so a retry cannot open two payments.
  final String idempotencyKey;

  PayState copyWith({
    Object? channelCode = _keep,
    bool? submitting,
    Object? problem = _keep,
    String? idempotencyKey,
  }) {
    return PayState(
      channelCode: identical(channelCode, _keep)
          ? this.channelCode
          : channelCode as String?,
      submitting: submitting ?? this.submitting,
      problem: identical(problem, _keep) ? this.problem : problem as String?,
      idempotencyKey: idempotencyKey ?? this.idempotencyKey,
    );
  }
}

/// Picks a channel and starts the payment.
///
/// Like booking, every attempt carries an idempotency key. It changes when the
/// channel changes or the server refuses, and is KEPT when the connection
/// drops, so a retry returns the first checkout instead of opening a second
/// payment.
class PayController extends Notifier<PayState> {
  @override
  PayState build() => PayState(idempotencyKey: newIdempotencyKey());

  void pick(String code) {
    if (state.submitting) return;
    state = state.copyWith(
      channelCode: code,
      problem: null,
      idempotencyKey: newIdempotencyKey(),
    );
  }

  /// Starts paying [bookingId] with the picked channel. Returns the checkout to
  /// open, or null when nothing was started; [PayState.problem] then says why.
  Future<PaymentCheckout?> start(int bookingId) async {
    final code = state.channelCode;
    if (code == null || state.submitting) return null;

    final repository = ref.read(paymentsRepositoryProvider);
    state = state.copyWith(submitting: true, problem: null);
    try {
      final checkout = await repository.createPayment(
        bookingId: bookingId,
        channelCode: code,
        idempotencyKey: state.idempotencyKey,
      );
      if (!ref.mounted) return checkout;
      state = state.copyWith(submitting: false);
      return checkout;
    } on PaymentNetworkFailure catch (failure) {
      // The payment may have been started. Keep the key: a retry returns it.
      if (!ref.mounted) return null;
      state = state.copyWith(submitting: false, problem: failure.message);
      return null;
    } on BookingFailure catch (failure) {
      if (!ref.mounted) return null;
      state = state.copyWith(
        submitting: false,
        problem: failure.message,
        idempotencyKey: newIdempotencyKey(),
      );
      return null;
    } catch (_) {
      if (!ref.mounted) return null;
      state = state.copyWith(
        submitting: false,
        problem: 'Something went wrong. Please try again.',
        idempotencyKey: newIdempotencyKey(),
      );
      return null;
    }
  }
}

/// The pay screen's state. Leaving the screen discards it.
final payProvider = NotifierProvider.autoDispose<PayController, PayState>(
  PayController.new,
);
