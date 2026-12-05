import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/features/profile/data/account_repository.dart';
import 'package:mobile/features/profile/data/sms_settings.dart';

/// The signed-in client's mobile number, SMS and sign-in code settings.
///
/// Fetched when a screen needs it and dropped when none does, so every visit
/// starts from the server's answer. A failed fetch stays failed (no automatic
/// retry): the screen shows the error and a Retry button.
class SmsSettingsNotifier extends AsyncNotifier<SmsSettings> {
  @override
  Future<SmsSettings> build() =>
      ref.read(accountRepositoryProvider).smsSettings();

  /// Replaces the settings with a newer answer from the server.
  void replace(SmsSettings settings) => state = AsyncData(settings);

  /// Fetches again, keeping the old value on screen while it loads.
  Future<void> refresh() async {
    state = await AsyncValue.guard(
      () => ref.read(accountRepositoryProvider).smsSettings(),
    );
  }
}

final smsSettingsProvider =
    AsyncNotifierProvider.autoDispose<SmsSettingsNotifier, SmsSettings>(
      SmsSettingsNotifier.new,
      retry: (_, _) => null,
    );
