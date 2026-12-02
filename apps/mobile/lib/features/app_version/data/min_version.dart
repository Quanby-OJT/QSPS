import 'package:flutter/foundation.dart';

/// The oldest build one store may still run, and where to update from.
class PlatformMinimum {
  const PlatformMinimum({required this.minBuild, this.storeUrl});

  /// The oldest build number that may still be used.
  final int minBuild;

  /// Where the update button goes, or null when BOQ has not set it.
  final String? storeUrl;

  factory PlatformMinimum.fromJson(Map<String, dynamic> json) {
    final build = json['minBuild'];
    final url = json['storeUrl'];
    return PlatformMinimum(
      // A missing or odd number allows every build rather than blocking one.
      minBuild: build is num ? build.toInt() : 1,
      // Only an https address is ever opened.
      storeUrl: url is String && url.startsWith('https://') ? url : null,
    );
  }
}

/// The answer of `GET /v1/mobile/min-version` (MOB-6).
class MinVersion {
  const MinVersion({this.android, this.ios});

  final PlatformMinimum? android;
  final PlatformMinimum? ios;

  factory MinVersion.fromJson(Map<String, dynamic> json) {
    PlatformMinimum? read(String key) {
      final value = json[key];
      return value is Map<String, dynamic>
          ? PlatformMinimum.fromJson(value)
          : null;
    }

    return MinVersion(android: read('android'), ios: read('ios'));
  }

  /// The rule for [platform], or null where the app has none (tests, desktop).
  PlatformMinimum? forPlatform(TargetPlatform platform) {
    return switch (platform) {
      TargetPlatform.android => android,
      TargetPlatform.iOS => ios,
      _ => null,
    };
  }
}
