// Payloads shaped exactly like the server's demo payment contracts
// (packages/contracts/src/modules/v1/payments/payments.schema.ts and
// demo-checkout.schema.ts). The server always sends the optional fields: the
// schemas give them `.nullable().default(null)` or `.default(false)`, so an
// absent value arrives as an explicit null or false, never as a missing key.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/payments/data/checkout_navigation.dart';
import 'package:mobile/features/payments/data/payment_models.dart';
import 'package:mobile/features/payments/presentation/widgets/payment_brand.dart';
import 'package:mobile/features/verification/data/verification_models.dart';

/// GET /payments/checkout/{bookingId}/channels with demo mode on: one demo
/// gateway per brand, plus a channel with no brand of its own.
Map<String, dynamic> checkoutChannelsBody() => {
  'bookingId': 41,
  'subtotalCentavos': 50000,
  'channels': [
    {
      'code': 'gcash',
      'name': 'GCash',
      'convenienceFeeCentavos': 1500,
      'totalCentavos': 51500,
      'brand': 'gcash',
      'colorHint': '#007dfe',
      'isSimulated': true,
    },
    {
      'code': 'maya',
      'name': 'Maya',
      'convenienceFeeCentavos': 1500,
      'totalCentavos': 51500,
      'brand': 'maya',
      'colorHint': '#00b464',
      'isSimulated': true,
    },
    {
      'code': 'card',
      'name': 'Credit/Debit Card',
      'convenienceFeeCentavos': 2000,
      'totalCentavos': 52000,
      'brand': 'card',
      'colorHint': '#1a1f71',
      'isSimulated': true,
    },
    {
      'code': 'linkbiz',
      'name': 'Landbank Link.Biz',
      'convenienceFeeCentavos': 0,
      'totalCentavos': 50000,
      'brand': 'linkbiz',
      'colorHint': '#00843d',
      'isSimulated': true,
    },
    {
      'code': 'otc',
      'name': 'Over the counter',
      'convenienceFeeCentavos': 0,
      'totalCentavos': 50000,
      'brand': null,
      'colorHint': null,
      'isSimulated': false,
    },
  ],
};

/// GET /payments/{paymentId}.
Map<String, dynamic> paymentStatusBody({
  required String status,
  required String bookingStatus,
  String? receiptNumber,
  String? channelCode = 'gcash',
  String? transactionNumber = 'GC-261206-7Q4K9M2X',
  bool isSimulated = true,
}) => {
  'paymentId': 7,
  'bookingId': 41,
  'referenceNumber': 'QSPS-261202-7YLJFX',
  'status': status,
  'bookingStatus': bookingStatus,
  'amountCentavos': 51500,
  'receiptNumber': receiptNumber,
  'channelCode': channelCode,
  'transactionNumber': transactionNumber,
  'isSimulated': isSimulated,
};

/// The return address the server signs into a demo checkout link for the app:
/// `${APP_WEB_URL}/payments/return?paymentId=N`.
const String webBase = 'https://qsps.example.test';
const String returnUrl = '$webBase/payments/return?paymentId=7';

/// The checkout URL a demo gateway hands back from POST /payments:
/// `${APP_WEB_URL}/demo-checkout/{providerCode}/{transactionNumber}?...`, with
/// the signed return address in its query.
Uri demoCheckoutUrl() =>
    Uri.parse('$webBase/demo-checkout/demo-gcash/GC-261206-7Q4K9M2X').replace(
      queryParameters: {
        'providerCode': 'demo-gcash',
        'transactionNumber': 'GC-261206-7Q4K9M2X',
        'return': returnUrl,
        'sig': 'a' * 64,
      },
    );

void main() {
  group('checkout channels as the demo server sends them', () {
    final channels = CheckoutChannels.fromJson(checkoutChannelsBody());

    test('every demo brand keeps its key, colour and Demo flag', () {
      expect(channels.bookingId, 41);
      expect(channels.subtotalCentavos, 50000);
      expect(channels.channels.map((c) => c.brand), [
        'gcash',
        'maya',
        'card',
        'linkbiz',
        null,
      ]);
      for (final channel in channels.channels.take(4)) {
        expect(channel.isSimulated, isTrue, reason: channel.code);
        expect(brandAccent(channel.colorHint), isNotNull, reason: channel.code);
        expect(
          brandIcon(channel.brand),
          isNot(Icons.payments_outlined),
          reason: '${channel.code} has its own mark',
        );
      }
    });

    test('explicit nulls read as no brand and no Demo marker', () {
      final plain = channels.channels.last;
      expect(plain.brand, isNull);
      expect(plain.colorHint, isNull);
      expect(plain.isSimulated, isFalse);
      expect(brandIcon(plain.brand), Icons.payments_outlined);
      expect(brandAccent(plain.colorHint), isNull);
    });

    test('fee and total come from the server unchanged', () {
      final card = channels.channels[2];
      expect(card.convenienceFeeCentavos, 2000);
      expect(card.totalCentavos, 52000);
      expect(card.hasFee, isTrue);
    });
  });

  group('starting a demo payment', () {
    test('POST /payments gives the mock checkout page address', () {
      final checkout = PaymentCheckout.fromJson({
        'paymentId': 7,
        'status': 'initiated',
        'amountCentavos': 51500,
        'convenienceFeeCentavos': 1500,
        'checkoutUrl': demoCheckoutUrl().toString(),
      });
      expect(
        checkout.checkoutUrl.path,
        '/demo-checkout/demo-gcash/GC-261206-7Q4K9M2X',
      );
      expect(checkout.checkoutUrl.queryParameters['return'], returnUrl);
    });

    test('the mock checkout page opens in the browser, not as a return', () {
      // Its query carries the return address, but its path is not the return
      // page, so opening it must not end checkout.
      expect(
        decideCheckoutNavigation(demoCheckoutUrl(), paymentId: 7).step,
        CheckoutStep.allow,
      );
    });

    test('the redirect after choosing an outcome ends checkout', () {
      // DemoCheckoutResult.redirectUrl is the signed return address.
      expect(
        decideCheckoutNavigation(Uri.parse(returnUrl), paymentId: 7).step,
        CheckoutStep.finished,
      );
    });

    test('the app link return still ends checkout', () {
      expect(
        decideCheckoutNavigation(
          Uri.parse('qsps://app/payments/return?paymentId=7'),
          paymentId: 7,
        ).step,
        CheckoutStep.finished,
      );
    });

    test('a return for another payment does not end this checkout', () {
      expect(
        isPaymentReturnUri(
          Uri.parse('$webBase/payments/return?paymentId=8'),
          paymentId: 7,
        ),
        isFalse,
      );
    });
  });

  group('payment status for each mock checkout outcome', () {
    test('success: paid, with the generated transaction number and Demo', () {
      final status = PaymentStatus.fromJson(
        paymentStatusBody(
          status: 'succeeded',
          bookingStatus: 'paid',
          receiptNumber: 'QSPS-R-261206-000007',
        ),
      );
      expect(status.outcome, PaymentOutcome.succeeded);
      expect(status.isPaid, isTrue);
      expect(status.transactionNumber, 'GC-261206-7Q4K9M2X');
      expect(status.channelCode, 'gcash');
      expect(status.receiptNumber, 'QSPS-R-261206-000007');
      expect(status.isSimulated, isTrue);
    });

    test('failure and cancel arrive as failed, and can be paid again', () {
      final status = PaymentStatus.fromJson(
        paymentStatusBody(status: 'failed', bookingStatus: 'pending_payment'),
      );
      expect(status.outcome, PaymentOutcome.notCompleted);
      expect(status.canPayAgain, isTrue);
      expect(status.receiptNumber, isNull);
    });

    test('timeout arrives as expired, and can be paid again', () {
      final status = PaymentStatus.fromJson(
        paymentStatusBody(status: 'expired', bookingStatus: 'pending_payment'),
      );
      expect(status.outcome, PaymentOutcome.notCompleted);
      expect(status.canPayAgain, isTrue);
    });

    test('before checkout opened: explicit nulls and no Demo flag', () {
      final status = PaymentStatus.fromJson(
        paymentStatusBody(
          status: 'initiated',
          bookingStatus: 'pending_payment',
          channelCode: null,
          transactionNumber: null,
          isSimulated: false,
        ),
      );
      expect(status.outcome, PaymentOutcome.waiting);
      expect(status.channelCode, isNull);
      expect(status.transactionNumber, isNull);
      expect(status.isSimulated, isFalse);
    });
  });

  test('a demo e-Receipt verifies as simulated', () {
    final receipt = ReceiptVerification.fromJson({
      'receiptNumber': 'QSPS-R-261206-000007',
      'amountCentavos': 51500,
      'issuedAt': '2026-12-06T01:51:00.000Z',
      'status': 'valid',
      'isSimulated': true,
    });
    expect(receipt.isValid, isTrue);
    expect(receipt.isSimulated, isTrue);
  });
}
