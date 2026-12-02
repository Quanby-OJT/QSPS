/// Where a tapped push notification takes the client (MOB-5).
///
/// The server sends only the event (`template`), the Reference Number, the
/// Booking id and, for payment events, the payment id. A payment event opens
/// that payment's status screen, which shows the result and the e-Receipt.
/// Every other event opens Home, where the client's booking is shown.
///
/// Documents and booking history get their own screens in MOB-4; add their
/// routes here when they exist.
library;

import 'package:mobile/features/payments/data/checkout_navigation.dart';

/// Events whose push opens the payment status screen when it names a payment.
const Set<String> kPaymentPushTemplates = {
  'payment_received',
  'payment_received_review',
  'payment_duplicate_review',
  'refund_settled',
};

/// The app location for a push's [data], or `/` (Home) when it names no
/// screen the app knows. Never throws: a malformed push still opens the app.
String pushLocation(Map<String, dynamic> data) {
  final template = data['template'];
  final paymentId = paymentIdFrom(data['paymentId']?.toString());
  if (template is String &&
      kPaymentPushTemplates.contains(template) &&
      paymentId != null) {
    return paymentReturnLocation(paymentId);
  }
  return '/';
}
