import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/push/data/push_routes.dart';

void main() {
  group('pushLocation (MOB-5)', () {
    test('a payment event opens that payment status screen', () {
      expect(
        pushLocation({
          'template': 'payment_received',
          'bookingId': '41',
          'paymentId': '313',
          'referenceNumber': 'QSPS-261202-4C5DB6',
        }),
        '/payments/return?paymentId=313',
      );
      expect(
        pushLocation({'template': 'refund_settled', 'paymentId': '9'}),
        '/payments/return?paymentId=9',
      );
    });

    test('a booking or document event opens Home', () {
      expect(pushLocation({'template': 'booking_confirmed'}), '/');
      expect(pushLocation({'template': 'document_ready'}), '/');
      expect(
        pushLocation({'template': 'booking_cancelled', 'paymentId': '9'}),
        '/',
      );
    });

    test('a malformed push still opens the app at Home', () {
      expect(pushLocation({}), '/');
      expect(
        pushLocation({'template': 'payment_received', 'paymentId': 'x'}),
        '/',
      );
      expect(
        pushLocation({'template': 'payment_received', 'paymentId': '-3'}),
        '/',
      );
      expect(pushLocation({'template': 7, 'paymentId': '1'}), '/');
    });
  });
}
