import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/bookings/data/booking_failures.dart';
import 'package:mobile/features/bookings/data/booking_models.dart';
import 'package:mobile/features/bookings/data/bookings_repository.dart';
import 'package:mobile/features/bookings/presentation/providers/bookings_providers.dart';
import 'package:mobile/features/payments/data/payment_failures.dart';
import 'package:mobile/features/payments/presentation/providers/payment_progress_controller.dart';
import 'package:mobile/features/payments/presentation/providers/payments_providers.dart';

import 'fakes.dart';

class CountingBookings extends BookingsRepository {
  CountingBookings() : super(Dio());

  int unpaidLookups = 0;

  @override
  Future<Booking?> unpaidBooking() async {
    unpaidLookups++;
    return null;
  }
}

void main() {
  late FakePaymentsRepository repository;
  late ProviderContainer container;

  PaymentProgressController controller() =>
      container.read(paymentProgressProvider.notifier);
  PaymentProgressState state() => container.read(paymentProgressProvider);

  setUp(() {
    repository = FakePaymentsRepository();
    container = ProviderContainer(
      overrides: [
        paymentsRepositoryProvider.overrideWithValue(repository),
        // No real waiting between checks.
        paymentPollDelayProvider.overrideWithValue((_) async {}),
      ],
    );
    container.listen(paymentProgressProvider, (_, _) {});
  });

  tearDown(() => container.dispose());

  test('asks until the server says the payment succeeded', () async {
    var asked = 0;
    repository.onStatus = (_) async {
      asked++;
      return asked < 3
          ? statusOf()
          : statusOf(
              status: 'succeeded',
              bookingStatus: 'paid',
              receiptNumber: 'RCP-2026-0007',
            );
    };

    await controller().begin(7);

    expect(asked, 3);
    expect(state().payment?.isPaid, isTrue);
    expect(state().settled, isTrue);
    expect(state().checking, isFalse);
    expect(state().timedOut, isFalse);
    expect(state().payment?.receiptNumber, 'RCP-2026-0007');
  });

  test(
    'a pending payment is never paid, even if the booking says paid',
    () async {
      repository.onStatus = (_) async =>
          statusOf(status: 'pending', bookingStatus: 'paid');

      await controller().begin(7);

      expect(state().payment?.isPaid, isFalse);
      expect(state().settled, isFalse);
      expect(state().timedOut, isTrue);
    },
  );

  test(
    'stops asking after the time is up and says it is still waiting',
    () async {
      repository.onStatus = (_) async => statusOf();

      await controller().begin(7);

      expect(repository.statusChecks, kPaymentMaxChecks);
      expect(state().timedOut, isTrue);
      expect(state().checking, isFalse);
      expect(state().settled, isFalse);
    },
  );

  test('"check again" starts a fresh round and can settle', () async {
    repository.onStatus = (_) async => statusOf();
    await controller().begin(7);
    expect(state().timedOut, isTrue);

    repository.onStatus = (_) async =>
        statusOf(status: 'succeeded', bookingStatus: 'paid');
    await controller().checkAgain();

    expect(state().timedOut, isFalse);
    expect(state().payment?.isPaid, isTrue);
  });

  test('a failed or expired payment is final, not paid', () async {
    repository.onStatus = (_) async => statusOf(status: 'failed');

    await controller().begin(7);

    expect(state().settled, isTrue);
    expect(state().payment?.isPaid, isFalse);
    expect(state().payment?.canPayAgain, isTrue);
    expect(repository.statusChecks, 1);
  });

  test('not found stops at once and says why', () async {
    repository.onStatus = (_) async =>
        throw const BookingFailure('Payment not found', status: 404);

    await controller().begin(7);

    expect(repository.statusChecks, 1);
    expect(state().problem, 'Payment not found');
    expect(state().checking, isFalse);
    expect(state().payment, isNull);
  });

  test('a lost connection keeps trying and then settles', () async {
    var asked = 0;
    repository.onStatus = (_) async {
      asked++;
      if (asked < 3) throw const PaymentNetworkFailure();
      return statusOf(status: 'succeeded', bookingStatus: 'paid');
    };

    await controller().begin(7);

    expect(asked, 3);
    expect(state().payment?.isPaid, isTrue);
    expect(state().problem, isNull);
  });

  test('a connection that never comes back ends with a problem', () async {
    repository.onStatus = (_) async => throw const PaymentNetworkFailure();

    await controller().begin(7);

    expect(repository.statusChecks, kPaymentMaxChecks);
    expect(state().timedOut, isTrue);
    expect(state().problem, isNotNull);
    expect(state().payment, isNull);
  });

  test('coming back to the app asks again unless it is settled', () async {
    repository.onStatus = (_) async => statusOf();
    await controller().begin(7);
    final before = repository.statusChecks;

    repository.onStatus = (_) async =>
        statusOf(status: 'succeeded', bookingStatus: 'paid');
    await controller().refreshIfUnsettled();
    expect(repository.statusChecks, before + 1);
    expect(state().payment?.isPaid, isTrue);

    await controller().refreshIfUnsettled();
    expect(repository.statusChecks, before + 1);
  });

  test('does nothing before it was started', () async {
    repository.onStatus = (_) async => statusOf();
    await controller().refreshIfUnsettled();
    await controller().checkAgain();
    expect(repository.statusChecks, 0);
  });

  test('a payment confirmed as paid refreshes the booking on Home', () async {
    final bookings = CountingBookings();
    final local = ProviderContainer(
      overrides: [
        paymentsRepositoryProvider.overrideWithValue(repository),
        bookingsRepositoryProvider.overrideWithValue(bookings),
        paymentPollDelayProvider.overrideWithValue((_) async {}),
      ],
    );
    addTearDown(local.dispose);
    local.listen(paymentProgressProvider, (_, _) {});
    local.listen(unpaidBookingProvider, (_, _) {});
    await local.read(unpaidBookingProvider.future);
    expect(bookings.unpaidLookups, 1);

    repository.onStatus = (_) async =>
        statusOf(status: 'succeeded', bookingStatus: 'paid');
    await local.read(paymentProgressProvider.notifier).begin(7);
    await local.read(unpaidBookingProvider.future);

    expect(bookings.unpaidLookups, 2);
  });

  test('a payment that is not paid leaves Home alone', () async {
    final bookings = CountingBookings();
    final local = ProviderContainer(
      overrides: [
        paymentsRepositoryProvider.overrideWithValue(repository),
        bookingsRepositoryProvider.overrideWithValue(bookings),
        paymentPollDelayProvider.overrideWithValue((_) async {}),
      ],
    );
    addTearDown(local.dispose);
    local.listen(paymentProgressProvider, (_, _) {});
    local.listen(unpaidBookingProvider, (_, _) {});
    await local.read(unpaidBookingProvider.future);

    repository.onStatus = (_) async => statusOf(status: 'failed');
    await local.read(paymentProgressProvider.notifier).begin(7);
    await local.read(unpaidBookingProvider.future);

    expect(bookings.unpaidLookups, 1);
  });
}
