import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/payments/data/checkout_navigation.dart';

CheckoutDecision decide(String address, {int paymentId = 12}) =>
    decideCheckoutNavigation(Uri.parse(address), paymentId: paymentId);

void main() {
  group('return links', () {
    test('builds the location the app shows a payment at', () {
      expect(paymentReturnLocation(12), '/payments/return?paymentId=12');
    });

    test('reads a payment number, and refuses anything else', () {
      expect(paymentIdFrom('12'), 12);
      expect(paymentIdFrom('0'), isNull);
      expect(paymentIdFrom('-4'), isNull);
      expect(paymentIdFrom('abc'), isNull);
      expect(paymentIdFrom(null), isNull);
    });

    test('the web return page of this payment finishes checkout', () {
      expect(
        isPaymentReturnUri(
          Uri.parse('https://qsps.boq.gov.ph/payments/return?paymentId=12'),
          paymentId: 12,
        ),
        isTrue,
      );
    });

    test('the host does not matter, so local and staging work too', () {
      expect(
        isPaymentReturnUri(
          Uri.parse('http://localhost:3001/payments/return?paymentId=12'),
          paymentId: 12,
        ),
        isTrue,
      );
      expect(
        isPaymentReturnUri(
          Uri.parse('https://staging.example.com/payments/return?paymentId=12'),
          paymentId: 12,
        ),
        isTrue,
      );
    });

    test("the app's own link finishes checkout", () {
      expect(
        isPaymentReturnUri(
          Uri.parse('qsps://app/payments/return?paymentId=12'),
          paymentId: 12,
        ),
        isTrue,
      );
    });

    test('a trailing slash is tolerated', () {
      expect(
        isPaymentReturnUri(
          Uri.parse('https://qsps.boq.gov.ph/payments/return/?paymentId=12'),
          paymentId: 12,
        ),
        isTrue,
      );
    });

    test('another payment is not this payment\'s return', () {
      expect(
        isPaymentReturnUri(
          Uri.parse('https://qsps.boq.gov.ph/payments/return?paymentId=13'),
          paymentId: 12,
        ),
        isFalse,
      );
    });

    test('a return link with no payment number still ends checkout', () {
      expect(
        isPaymentReturnUri(
          Uri.parse('https://qsps.boq.gov.ph/payments/return'),
          paymentId: 12,
        ),
        isTrue,
      );
    });

    test('other pages and other schemes are not a return', () {
      expect(
        isPaymentReturnUri(
          Uri.parse(
            'https://qsps.boq.gov.ph/payments/return-fake?paymentId=12',
          ),
          paymentId: 12,
        ),
        isFalse,
      );
      expect(
        isPaymentReturnUri(
          Uri.parse('gcash://payments/return?paymentId=12'),
          paymentId: 12,
        ),
        isFalse,
      );
    });
  });

  group('decideCheckoutNavigation', () {
    test('lets the browser load a gateway page', () {
      expect(
        decide('https://pay.gateway.example/checkout/abc').step,
        CheckoutStep.allow,
      );
      expect(decide('about:blank').step, CheckoutStep.allow);
    });

    test('finishes on the return page', () {
      expect(
        decide('https://qsps.boq.gov.ph/payments/return?paymentId=12').step,
        CheckoutStep.finished,
      );
    });

    test('hands a wallet app its own address', () {
      final decision = decide('gcash://pay?token=abc');
      expect(decision.step, CheckoutStep.openExternally);
      expect(decision.target.toString(), 'gcash://pay?token=abc');
      expect(decision.fallback, isNull);
    });

    test('blocks addresses that read local data or run code', () {
      for (final address in [
        'javascript:alert(1)',
        'file:///data/data/app/secret',
        'data:text/html,hello',
        'content://media/external/file/1',
        'ftp://example.com/file',
      ]) {
        expect(decide(address).step, CheckoutStep.block, reason: address);
      }
    });

    test('is not fooled by upper-case schemes', () {
      expect(decide('JAVASCRIPT:alert(1)').step, CheckoutStep.block);
    });
  });

  group('Android intent links', () {
    test('opens the named scheme and keeps the fallback page', () {
      final decision = decide(
        'intent://pay/start?token=abc#Intent;scheme=gcash;'
        'package=com.globe.gcash.android;'
        'S.browser_fallback_url=https%3A%2F%2Fpay.gateway.example%2Fweb;end',
      );
      expect(decision.step, CheckoutStep.openExternally);
      expect(decision.target.toString(), 'gcash://pay/start?token=abc');
      expect(decision.fallback.toString(), 'https://pay.gateway.example/web');
    });

    test('works without a fallback page', () {
      final decision = decide(
        'intent://pay/start#Intent;scheme=maya;package=com.paymaya;end',
      );
      expect(decision.step, CheckoutStep.openExternally);
      expect(decision.target.toString(), 'maya://pay/start');
      expect(decision.fallback, isNull);
    });

    test('ignores a fallback that is not a web page', () {
      final decision = decide(
        'intent://pay#Intent;scheme=gcash;'
        'S.browser_fallback_url=javascript%3Aalert(1);end',
      );
      expect(decision.step, CheckoutStep.openExternally);
      expect(decision.fallback, isNull);
    });

    test('an intent with no scheme and no fallback is blocked', () {
      expect(
        decide('intent://pay#Intent;package=x;end').step,
        CheckoutStep.block,
      );
    });

    test('an intent with no scheme but a fallback page loads the page', () {
      final decision = decide(
        'intent://pay#Intent;S.browser_fallback_url=https%3A%2F%2Fa.example;end',
      );
      expect(decision.step, CheckoutStep.loadPage);
      expect(decision.target.toString(), 'https://a.example');
    });

    test('a fallback page that is the return page finishes checkout', () {
      expect(
        decide(
          'intent://pay#Intent;S.browser_fallback_url='
          'https%3A%2F%2Fqsps.boq.gov.ph%2Fpayments%2Freturn%3FpaymentId%3D12;end',
        ).step,
        CheckoutStep.finished,
      );
    });

    test('an intent cannot smuggle in a blocked scheme', () {
      expect(
        decide('intent://x#Intent;scheme=javascript;end').step,
        CheckoutStep.block,
      );
      expect(
        decide('intent://x#Intent;scheme=intent;end').step,
        CheckoutStep.block,
      );
    });

    test('an intent that points at our own return link finishes checkout', () {
      expect(
        decide(
          'intent://app/payments/return?paymentId=12#Intent;scheme=qsps;end',
        ).step,
        CheckoutStep.finished,
      );
    });
  });
}
