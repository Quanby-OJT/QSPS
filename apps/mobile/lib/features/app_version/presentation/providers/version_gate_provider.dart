import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/constants/app_build.dart';
import 'package:mobile/features/app_version/data/app_version_repository.dart';

/// Where the "is this build still allowed" check stands (MOB-6).
enum VersionPhase {
  /// Not started.
  idle,

  /// Asking the server. Nothing waits for it.
  checking,

  /// This build is older than the oldest one BOQ allows: the app must be
  /// updated before anything else opens.
  outdated,

  /// Allowed, or the answer could not be had. The app opens as usual.
  done,
}

class VersionGate {
  const VersionGate(this.phase, [this.storeUrl]);

  final VersionPhase phase;

  /// Where the update button goes. Set while [phase] is
  /// [VersionPhase.outdated], and null when BOQ has not set a link.
  final String? storeUrl;
}

/// The running app's build number. Overridden in tests.
final appBuildNumberProvider = Provider<int>((ref) => AppBuild.number);

/// The platform whose rule applies. Overridden in tests.
final versionGatePlatformProvider = Provider<TargetPlatform>(
  (ref) => defaultTargetPlatform,
);

/// Decides whether this launch must stop at the update screen.
///
/// The router starts it once per launch. It never holds the app up: while it
/// asks, the app opens as usual, and a slow, offline or failed answer counts
/// as "allowed", so a bad connection can never lock anyone out. Only a clear
/// answer that this build is too old sends the user to the update screen.
class VersionGateNotifier extends Notifier<VersionGate> {
  /// How long the answer may take before the app stops waiting for it.
  static const _timeout = Duration(seconds: 5);

  @override
  VersionGate build() => const VersionGate(VersionPhase.idle);

  Future<void> begin() async {
    if (state.phase != VersionPhase.idle) return;
    state = const VersionGate(VersionPhase.checking);

    try {
      final minimum = await ref
          .read(appVersionRepositoryProvider)
          .fetch()
          .timeout(_timeout);
      final rule = minimum?.forPlatform(ref.read(versionGatePlatformProvider));
      final build = ref.read(appBuildNumberProvider);
      state = rule != null && build < rule.minBuild
          ? VersionGate(VersionPhase.outdated, rule.storeUrl)
          : const VersionGate(VersionPhase.done);
    } catch (_) {
      // Offline, slow or a server error: the check is a safeguard, not a
      // reason to keep anyone out.
      state = const VersionGate(VersionPhase.done);
    }
  }

  /// Asks again, for a user who updated or whose build BOQ has since allowed.
  Future<void> recheck() async {
    state = const VersionGate(VersionPhase.idle);
    await begin();
  }
}

final versionGateProvider = NotifierProvider<VersionGateNotifier, VersionGate>(
  VersionGateNotifier.new,
);
