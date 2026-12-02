import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/features/bookings/data/booking_failures.dart';
import 'package:mobile/features/bookings/data/booking_models.dart';
import 'package:mobile/features/bookings/data/idempotency_key.dart';
import 'package:mobile/features/bookings/data/manila_time.dart';
import 'package:mobile/features/bookings/presentation/providers/bookings_providers.dart';

/// Which item of which Booking is being moved.
class RescheduleArgs {
  const RescheduleArgs({
    required this.bookingId,
    required this.item,
    this.rescheduleLimit,
  });

  final int bookingId;
  final BookingItem item;

  /// `booking.max_reschedules`, when the server says it.
  final int? rescheduleLimit;
}

const Object _keep = Object();

class RescheduleState {
  const RescheduleState({
    required this.month,
    required this.idempotencyKey,
    this.args,
    this.slot,
    this.submitting = false,
    this.problem,
  });

  /// Null until the screen has started.
  final RescheduleArgs? args;

  /// The Manila month shown, "YYYY-MM".
  final String month;

  /// The new slot picked, or null.
  final SlotAvailability? slot;
  final bool submitting;

  /// Why the last try did not move the item.
  final String? problem;

  /// One key per attempt, so a retry cannot move the item twice.
  final String idempotencyKey;

  RescheduleState copyWith({
    Object? args = _keep,
    String? month,
    Object? slot = _keep,
    bool? submitting,
    Object? problem = _keep,
    String? idempotencyKey,
  }) {
    return RescheduleState(
      args: identical(args, _keep) ? this.args : args as RescheduleArgs?,
      month: month ?? this.month,
      slot: identical(slot, _keep) ? this.slot : slot as SlotAvailability?,
      submitting: submitting ?? this.submitting,
      problem: identical(problem, _keep) ? this.problem : problem as String?,
      idempotencyKey: idempotencyKey ?? this.idempotencyKey,
    );
  }
}

/// Moves one booked item to another open slot for the same Service and
/// location (BKG-5). The server checks the rules: the item is booked, it is
/// under `booking.max_reschedules`, and it is at least
/// `booking.reschedule_min_hours_before` before it starts. Its message is shown
/// as it is.
///
/// Like booking, every attempt carries an idempotency key. It changes when the
/// picked slot changes or the server refuses, and is KEPT when the connection
/// drops, so a retry returns the first answer instead of moving the item twice.
class RescheduleController extends Notifier<RescheduleState> {
  @override
  RescheduleState build() => RescheduleState(
    month: manilaMonthOf(DateTime.now()),
    idempotencyKey: newIdempotencyKey(),
  );

  /// Starts on the month the item is in now, or this month if that has passed.
  void begin(RescheduleArgs args) {
    final current = manilaMonthOf(DateTime.now());
    final itemMonth = manilaMonthOf(args.item.startsAt);
    state = RescheduleState(
      args: args,
      month: itemMonth.compareTo(current) < 0 ? current : itemMonth,
      idempotencyKey: newIdempotencyKey(),
    );
  }

  /// Shows another month. Months before this one are never offered.
  void shiftMonthBy(int delta) {
    final next = shiftMonth(state.month, delta);
    if (next.compareTo(manilaMonthOf(DateTime.now())) < 0) return;
    state = state.copyWith(month: next, slot: null);
  }

  void pickSlot(SlotAvailability? slot) {
    state = state.copyWith(
      slot: slot,
      problem: null,
      idempotencyKey: newIdempotencyKey(),
    );
  }

  /// Moves the item. Returns the updated Booking, or null when it did not move;
  /// [RescheduleState.problem] then says why.
  Future<Booking?> confirm() async {
    final args = state.args;
    final slot = state.slot;
    if (args == null || slot == null || state.submitting) return null;

    final repository = ref.read(bookingsRepositoryProvider);
    state = state.copyWith(submitting: true, problem: null);
    try {
      final updated = await repository.rescheduleItem(
        bookingId: args.bookingId,
        bookingItemId: args.item.id,
        scheduleSlotId: slot.id,
        idempotencyKey: state.idempotencyKey,
      );
      if (!ref.mounted) return updated;
      state = state.copyWith(submitting: false);
      ref.invalidate(unpaidBookingProvider);
      ref.invalidate(slotAvailabilityProvider);
      return updated;
    } on BookingNetworkFailure catch (failure) {
      // The item may have moved. Keep the key: a retry returns that answer.
      if (!ref.mounted) return null;
      state = state.copyWith(submitting: false, problem: failure.message);
      return null;
    } on BookingSlotFailure catch (failure) {
      // The slot is full or closed: pick another, and show what is open now.
      if (!ref.mounted) return null;
      state = state.copyWith(
        submitting: false,
        problem: failure.message,
        slot: null,
        idempotencyKey: newIdempotencyKey(),
      );
      ref.invalidate(slotAvailabilityProvider);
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

/// The reschedule screen's state. Leaving the screen discards it.
final rescheduleProvider =
    NotifierProvider.autoDispose<RescheduleController, RescheduleState>(
      RescheduleController.new,
    );
