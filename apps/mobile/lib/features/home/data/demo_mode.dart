import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/services/api/api_client.dart';

/// Whether the server runs in demo mode, read from the public
/// `GET /mobile/demo-mode` endpoint (`{demoMode, demoBannerText}`).
///
/// Both fields are optional on purpose: a server that does not have the
/// endpoint yet, or answers with something unexpected, counts as "not a demo",
/// so the banner stays hidden and nothing else changes.
class DemoModeStatus {
  const DemoModeStatus({required this.enabled, this.bannerText});

  /// No demo: the banner is hidden.
  static const off = DemoModeStatus(enabled: false);

  /// Shown when the server turns demo mode on without its own text.
  static const defaultBannerText = 'DEMO MODE: simulated payments and messages';

  factory DemoModeStatus.fromJson(Object? json) {
    if (json is! Map) return off;
    final enabled = json['demoMode'] == true;
    final text = json['demoBannerText'];
    return DemoModeStatus(
      enabled: enabled,
      bannerText: text is String && text.trim().isNotEmpty ? text.trim() : null,
    );
  }

  final bool enabled;

  /// The server's banner text, or null to use [defaultBannerText].
  final String? bannerText;

  /// What the banner says.
  String get label => bannerText ?? defaultBannerText;
}

/// Reads the demo-mode switch. It needs no session, so the banner also shows
/// on the sign-in screens.
class DemoModeRepository {
  DemoModeRepository(this._dio);

  final Dio _dio;

  static String get endpoint => '${ApiConstants.versionedUrl}/mobile/demo-mode';

  /// The switch, or [DemoModeStatus.off] when the server could not say.
  Future<DemoModeStatus> fetch() async {
    try {
      final response = await _dio.get<Object?>(endpoint);
      if (response.statusCode != 200) return DemoModeStatus.off;
      return DemoModeStatus.fromJson(response.data);
    } catch (_) {
      return DemoModeStatus.off;
    }
  }
}

final demoModeRepositoryProvider = Provider<DemoModeRepository>((ref) {
  return DemoModeRepository(ref.watch(dioProvider));
});

/// Asked once per launch. The switch only changes with a server restart.
final demoModeProvider = FutureProvider<DemoModeStatus>((ref) {
  return ref.watch(demoModeRepositoryProvider).fetch();
});
