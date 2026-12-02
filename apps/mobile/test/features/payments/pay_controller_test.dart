import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/bookings/data/booking_failures.dart';
import 'package:mobile/features/payments/data/payment_failures.dart';
import 'package:mobile/features/payments/data/payment_models.dart';
import 'package:mobile/features/payments/presentation/providers/pay_controller.dart';
import 'package:mobile/features/payments/presentation/providers/payments_providers.dart';

import 'fakes.dart';

void main() {
  late FakePaymentsRepository repository;
  late ProviderContainer container;

  PayController controller() => container.read(payProvider.notifier);
  PayState state() => container.read(payProvider);

  setUp(() {
    repository = FakePaymentsRepository();
    container = ProviderContainer(
      overrides: [paymentsRepositoryProvider.overrideWithValue(repository)],
    );
    container.listen(payProvider, (_, _) {});
  });

  tearDown(() => container.dispose());

  test('nothing is sent until a channel is picked', () async {
    repository.onCreate = () async => checkoutOf();
    expect(await controller().start(41), isNull);
    expect(repository.created, isEmpty);
  });

  test(
    'starts the payment with the booking, the channel and the key',
    () async {
      repository.onCreate = () async => checkoutOf(paymentId: 9);
      controller().pick('gcash');
      final key = state().idempotencyKey;

      final checkout = await controller().start(41);

      expect(checkout?.paymentId, 9);
      expect(repository.created.single, {
        'bookingId': 41,
        'channelCode': 'gcash',
        'key': key,
      });
      expect(state().submitting, isFalse);
      expect(state().problem, isNull);
    },
  );

  test('picking another channel makes a new key', () {
    controller().pick('gcash');
    final first = state().idempotencyKey;
    controller().pick('card');
    expect(state().channelCode, 'card');
    expect(state().idempotencyKey, isNot(first));
  });

  test(
    'a lost connection keeps the key, so a retry cannot pay twice',
    () async {
      repository.onCreate = () async => throw const PaymentNetworkFailure();
      controller().pick('gcash');
      final key = state().idempotencyKey;

      expect(await controller().start(41), isNull);
      expect(state().problem, contains('not be charged twice'));
      expect(state().idempotencyKey, key);
      expect(state().submitting, isFalse);

      repository.onCreate = () async => checkoutOf();
      await controller().start(41);
      expect(repository.created.map((c) => c['key']), [key, key]);
    },
  );

  test("a refusal shows the server's words and changes the key", () async {
    repository.onCreate = () async => throw const BookingFailure(
      'This booking is not awaiting payment',
      status: 409,
    );
    controller().pick('gcash');
    final key = state().idempotencyKey;

    expect(await controller().start(41), isNull);
    expect(state().problem, 'This booking is not awaiting payment');
    expect(state().idempotencyKey, isNot(key));
  });

  test('a second tap while starting is ignored', () async {
    final gate = Completer<PaymentCheckout>();
    repository.onCreate = () => gate.future;
    controller().pick('gcash');

    final first = controller().start(41);
    expect(state().submitting, isTrue);
    expect(await controller().start(41), isNull);
    expect(repository.created, hasLength(1));

    gate.complete(checkoutOf());
    expect((await first)?.paymentId, 7);
  });

  test('the channel cannot change while the payment is starting', () async {
    final gate = Completer<PaymentCheckout>();
    repository.onCreate = () => gate.future;
    controller().pick('gcash');
    final pending = controller().start(41);

    controller().pick('card');
    expect(state().channelCode, 'gcash');

    gate.complete(checkoutOf());
    await pending;
  });

  test('unexpected errors become a plain retry message', () async {
    repository.onCreate = () async => throw StateError('boom');
    controller().pick('gcash');
    expect(await controller().start(41), isNull);
    expect(state().problem, 'Something went wrong. Please try again.');
  });
}
