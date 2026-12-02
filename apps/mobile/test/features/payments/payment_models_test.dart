import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/payments/data/payment_models.dart';

Map<String, dynamic> statusJson({
  String status = 'pending',
  String bookingStatus = 'pending_payment',
  Object? receiptNumber,
}) => {
  'paymentId': 7,
  'bookingId': 41,
  'referenceNumber': 'QSPS-261202-7YLJFX',
  'status': status,
  'bookingStatus': bookingStatus,
  'amountCentavos': 51500,
  'receiptNumber': receiptNumber,
};

void main() {
  group('CheckoutChannels', () {
    test('reads the Service fees and each channel with its fee and total', () {
      final checkout = CheckoutChannels.fromJson({
        'bookingId': 41,
        'subtotalCentavos': 50000,
        'channels': [
          {
            'code': 'gcash',
            'name': 'GCash',
            'convenienceFeeCentavos': 1500,
            'totalCentavos': 51500,
          },
          {
            'code': 'card',
            'name': 'Card',
            'convenienceFeeCentavos': 0,
            'totalCentavos': 50000,
          },
        ],
      });

      expect(checkout.bookingId, 41);
      expect(checkout.subtotalCentavos, 50000);
      expect(checkout.channels.map((c) => c.code), ['gcash', 'card']);
      expect(checkout.channels.first.totalCentavos, 51500);
      expect(checkout.channels.first.hasFee, isTrue);
      expect(checkout.channels.last.hasFee, isFalse);
    });

    test('accepts a booking with no channel open', () {
      final checkout = CheckoutChannels.fromJson({
        'bookingId': 41,
        'subtotalCentavos': 50000,
        'channels': <Object?>[],
      });
      expect(checkout.channels, isEmpty);
    });

    test('refuses an answer with a missing field', () {
      expect(
        () => CheckoutChannels.fromJson({'bookingId': 41, 'channels': []}),
        throwsFormatException,
      );
      expect(
        () => CheckoutChannels.fromJson({
          'bookingId': 41,
          'subtotalCentavos': 50000,
          'channels': 'none',
        }),
        throwsFormatException,
      );
    });
  });

  group('PaymentCheckout', () {
    test('reads the payment and the checkout address', () {
      final checkout = PaymentCheckout.fromJson({
        'paymentId': 7,
        'status': 'pending',
        'amountCentavos': 51500,
        'convenienceFeeCentavos': 1500,
        'checkoutUrl': 'https://pay.gateway.example/checkout/abc',
      });
      expect(checkout.paymentId, 7);
      expect(checkout.amountCentavos, 51500);
      expect(checkout.convenienceFeeCentavos, 1500);
      expect(checkout.checkoutUrl.host, 'pay.gateway.example');
    });

    test('refuses a checkout address that is not an address', () {
      expect(
        () => PaymentCheckout.fromJson({
          'paymentId': 7,
          'status': 'pending',
          'amountCentavos': 51500,
          'convenienceFeeCentavos': 0,
          'checkoutUrl': 'pay.gateway.example/checkout',
        }),
        throwsFormatException,
      );
    });
  });

  group('PaymentStatus', () {
    test('only a succeeded payment is paid', () {
      final expected = {
        'initiated': PaymentOutcome.waiting,
        'pending': PaymentOutcome.waiting,
        'succeeded': PaymentOutcome.succeeded,
        'failed': PaymentOutcome.notCompleted,
        'expired': PaymentOutcome.notCompleted,
        'refunded': PaymentOutcome.refunded,
        'something_new': PaymentOutcome.unknown,
      };
      expected.forEach((status, outcome) {
        final payment = PaymentStatus.fromJson(statusJson(status: status));
        expect(payment.outcome, outcome, reason: status);
        expect(payment.isPaid, status == 'succeeded', reason: status);
      });
    });

    test('a paid booking alone does not make the payment paid', () {
      final payment = PaymentStatus.fromJson(
        statusJson(status: 'pending', bookingStatus: 'paid'),
      );
      expect(payment.isPaid, isFalse);
    });

    test('keeps the receipt number only when there is one', () {
      expect(
        PaymentStatus.fromJson(
          statusJson(receiptNumber: 'RCP-2026-0007'),
        ).receiptNumber,
        'RCP-2026-0007',
      );
      expect(PaymentStatus.fromJson(statusJson()).receiptNumber, isNull);
      expect(
        PaymentStatus.fromJson(statusJson(receiptNumber: '')).receiptNumber,
        isNull,
      );
    });

    test('can be paid again only while the booking awaits payment', () {
      expect(
        PaymentStatus.fromJson(statusJson(status: 'failed')).canPayAgain,
        isTrue,
      );
      expect(
        PaymentStatus.fromJson(
          statusJson(status: 'failed', bookingStatus: 'cancelled'),
        ).canPayAgain,
        isFalse,
      );
    });

    test('refuses an answer with a missing field', () {
      final json = statusJson()..remove('status');
      expect(() => PaymentStatus.fromJson(json), throwsFormatException);
    });
  });
}
