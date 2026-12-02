import 'package:flutter/widgets.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/navigation/app_router.dart';
import 'package:mobile/features/bookings/data/booking_models.dart';
import 'package:mobile/features/payments/presentation/providers/pay_controller.dart';

/// Opens the pay screen for a booking awaiting payment.
void openPayment(BuildContext context, Booking booking) {
  context.push<void>(AppRoutes.pay, extra: PayArgs.forBooking(booking));
}
