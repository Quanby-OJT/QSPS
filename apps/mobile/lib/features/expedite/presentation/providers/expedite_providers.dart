import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/features/bookings/data/booking_failures.dart';
import 'package:mobile/features/bookings/data/booking_models.dart';
import 'package:mobile/features/bookings/presentation/providers/bookings_providers.dart';
import 'package:mobile/features/expedite/data/expedite_models.dart';
import 'package:mobile/features/expedite/data/expedite_repository.dart';
import 'package:mobile/services/api/api_client.dart';

final expediteRepositoryProvider = Provider<ExpediteRepository>((ref) {
  return ExpediteRepository(ref.watch(dioProvider));
});

Future<Lookup<T>> _look<T>(Future<T> Function() load) async {
  try {
    return Lookup<T>.loaded(await load());
  } on BookingFailure catch (error) {
    return Lookup<T>.failed(error.message);
  } catch (_) {
    return Lookup<T>.failed('Something went wrong. Please try again.');
  }
}

/// Whether BOQ is taking expedite requests now.
final expediteEnabledProvider = FutureProvider.autoDispose<Lookup<bool>>((ref) {
  return _look(ref.watch(expediteRepositoryProvider).isEnabled);
});

/// The client's expedite requests, newest first.
final myExpediteRequestsProvider =
    FutureProvider.autoDispose<Lookup<List<ExpediteRequest>>>((ref) {
      return _look(ref.watch(expediteRepositoryProvider).myRequests);
    });

/// The questionnaire and policies for one Service, loaded together.
typedef ExpediteServiceTerms = ({
  BookingForm? form,
  List<PolicySummary> policies,
});

final expediteTermsProvider = FutureProvider.autoDispose
    .family<Lookup<ExpediteServiceTerms>, int>((ref, serviceId) {
      final repository = ref.watch(expediteRepositoryProvider);
      return _look(() async {
        final results = await Future.wait<Object?>([
          repository.form(serviceId),
          repository.policies(serviceId),
        ]);
        return (
          form: results[0] as BookingForm?,
          policies: results[1]! as List<PolicySummary>,
        );
      });
    });
