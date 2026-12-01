import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/features/support/data/support_contacts.dart';
import 'package:mobile/features/support/data/support_repository.dart';

/// The Bureau's contact details. A failed request becomes
/// [SupportLookup.failed] and not an error state, so the screen shows its own
/// "try again" and nothing retries behind the user's back.
final supportContactsProvider = FutureProvider.autoDispose<SupportLookup>((
  ref,
) async {
  try {
    final contacts = await ref.watch(supportRepositoryProvider).fetchContacts();
    return SupportLookup.loaded(contacts);
  } catch (_) {
    return const SupportLookup.failed();
  }
});
