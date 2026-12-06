import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/features/bookings/data/booking_failures.dart';
import 'package:mobile/features/bookings/data/booking_models.dart';
import 'package:mobile/features/bookings/data/bookings_repository.dart';
import 'package:mobile/services/api/api_client.dart';

final bookingsRepositoryProvider = Provider<BookingsRepository>((ref) {
  return BookingsRepository(ref.watch(dioProvider));
});

/// What a lookup found, or why it failed.
///
/// A failed request becomes [Lookup.failed] and not an error state, so the
/// screen shows its own "try again" and nothing retries behind the user's back.
class Lookup<T> {
  const Lookup.loaded(T this.data) : failure = null, noConnection = false;
  const Lookup.failed(String this.failure, {this.noConnection = false})
    : data = null;

  final T? data;
  final String? failure;

  /// The failure was no answer from the server (offline), not a refusal.
  final bool noConnection;

  bool get failed => failure != null;
}

Future<Lookup<T>> _look<T>(Future<T> Function() load) async {
  try {
    return Lookup<T>.loaded(await load());
  } on BookingFailure catch (error) {
    return Lookup<T>.failed(error.message);
  } catch (_) {
    return Lookup<T>.failed('Something went wrong. Please try again.');
  }
}

/// The Services open for booking.
final availableServicesProvider =
    FutureProvider.autoDispose<Lookup<List<BookableService>>>((ref) {
      final repository = ref.watch(bookingsRepositoryProvider);
      return _look(repository.availableServices);
    });

/// The locations open for booking.
final availableLocationsProvider =
    FutureProvider.autoDispose<Lookup<List<BookableLocation>>>((ref) {
      final repository = ref.watch(bookingsRepositoryProvider);
      return _look(repository.availableLocations);
    });

/// Which slots to list: one Service at one location in one Manila month.
class SlotQuery {
  const SlotQuery({
    required this.serviceId,
    required this.locationId,
    required this.month,
  });

  final int serviceId;
  final int locationId;
  final String month;

  @override
  bool operator ==(Object other) =>
      other is SlotQuery &&
      other.serviceId == serviceId &&
      other.locationId == locationId &&
      other.month == month;

  @override
  int get hashCode => Object.hash(serviceId, locationId, month);
}

/// Slot availability, always fresh when the screen opens.
final slotAvailabilityProvider = FutureProvider.autoDispose
    .family<Lookup<List<SlotAvailability>>, SlotQuery>((ref, query) {
      final repository = ref.watch(bookingsRepositoryProvider);
      return _look(
        () => repository.slotAvailability(
          serviceId: query.serviceId,
          locationId: query.locationId,
          month: query.month,
        ),
      );
    });

/// The client's one booking awaiting payment, or none.
final unpaidBookingProvider = FutureProvider.autoDispose<Lookup<Booking?>>((
  ref,
) {
  final repository = ref.watch(bookingsRepositoryProvider);
  return _look(repository.unpaidBooking);
});
