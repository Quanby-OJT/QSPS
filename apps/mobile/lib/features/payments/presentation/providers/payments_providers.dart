import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/features/bookings/data/booking_failures.dart';
import 'package:mobile/features/bookings/presentation/providers/bookings_providers.dart';
import 'package:mobile/features/payments/data/payment_models.dart';
import 'package:mobile/features/payments/data/payments_repository.dart';
import 'package:mobile/services/api/api_client.dart';

final paymentsRepositoryProvider = Provider<PaymentsRepository>((ref) {
  return PaymentsRepository(ref.watch(dioProvider));
});

/// The channels a booking can be paid with, fresh whenever the screen opens.
///
/// A failed request becomes [Lookup.failed] and not an error state, so the
/// screen shows its own "try again" and nothing retries behind the user's back.
final checkoutChannelsProvider = FutureProvider.autoDispose
    .family<Lookup<CheckoutChannels>, int>((ref, bookingId) async {
      final repository = ref.watch(paymentsRepositoryProvider);
      try {
        return Lookup<CheckoutChannels>.loaded(
          await repository.checkoutChannels(bookingId),
        );
      } on BookingFailure catch (error) {
        return Lookup<CheckoutChannels>.failed(error.message);
      } catch (_) {
        return const Lookup<CheckoutChannels>.failed(
          'Something went wrong. Please try again.',
        );
      }
    });
