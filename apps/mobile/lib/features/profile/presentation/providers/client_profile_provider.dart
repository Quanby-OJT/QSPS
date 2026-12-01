import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/constants/privacy_notice_constants.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/profile/data/client_profile.dart';
import 'package:mobile/features/profile/data/profile_repository.dart';

/// The signed-in client's profile (MOB-1).
///
/// `null` means "nothing to hold the user back for": nobody is signed in, or
/// the profile could not be fetched. A failed fetch counts as open because the
/// server is the authority: it refuses the actions that need a complete
/// profile, so the app does not have to block every screen while offline.
///
/// The provider watches the session, so signing out drops the profile and the
/// next account to sign in gets a fresh one.
class ClientProfileNotifier extends AsyncNotifier<ClientProfile?> {
  @override
  Future<ClientProfile?> build() async {
    final session = ref.watch(authStateProvider).value;
    if (session == null) return null;

    try {
      return await ref.read(profileRepositoryProvider).getProfile();
    } on DioException {
      return null;
    } on StateError {
      return null;
    }
  }

  /// Saves the profile. A failure is thrown to the caller so the form can show
  /// it; on success the new profile replaces the old one and the router lets
  /// the user in.
  Future<void> save({
    required String name,
    required String mobile,
    required String birthDate,
    required String nationality,
    required String gender,
  }) async {
    final profile = await ref
        .read(profileRepositoryProvider)
        .updateProfile(
          name: name,
          mobile: mobile,
          birthDate: birthDate,
          nationality: nationality,
          gender: gender,
        );
    state = AsyncData(profile);
  }

  /// Accepts the Privacy Notice version this build shows.
  Future<void> acceptPrivacyNotice() async {
    final profile = await ref
        .read(profileRepositoryProvider)
        .acceptPrivacyNotice(PrivacyNoticeConstants.version);
    state = AsyncData(profile);
  }
}

final clientProfileProvider =
    AsyncNotifierProvider<ClientProfileNotifier, ClientProfile?>(
      ClientProfileNotifier.new,
    );
