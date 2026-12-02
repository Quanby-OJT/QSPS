import 'package:flutter/foundation.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/app_version/data/min_version.dart';

void main() {
  group('MinVersion.fromJson', () {
    test('reads a build number and a store link for each platform', () {
      final minimum = MinVersion.fromJson({
        'android': {
          'minBuild': 7,
          'storeUrl': 'https://play.google.com/store/apps/details?id=x',
        },
        'ios': {'minBuild': 3, 'storeUrl': null},
      });

      expect(minimum.android?.minBuild, 7);
      expect(
        minimum.android?.storeUrl,
        'https://play.google.com/store/apps/details?id=x',
      );
      expect(minimum.ios?.minBuild, 3);
      expect(minimum.ios?.storeUrl, isNull);
    });

    test('a missing or odd build number allows every build', () {
      final minimum = MinVersion.fromJson({
        'android': {'storeUrl': null},
        'ios': {'minBuild': 'many', 'storeUrl': null},
      });

      expect(minimum.android?.minBuild, 1);
      expect(minimum.ios?.minBuild, 1);
    });

    test('only an https store link is kept', () {
      final minimum = MinVersion.fromJson({
        'android': {'minBuild': 2, 'storeUrl': 'http://example.com/app'},
        'ios': {'minBuild': 2, 'storeUrl': 'itms-apps://apps.apple.com/x'},
      });

      expect(minimum.android?.storeUrl, isNull);
      expect(minimum.ios?.storeUrl, isNull);
    });

    test('a platform the server left out has no rule', () {
      final minimum = MinVersion.fromJson({
        'android': {'minBuild': 2, 'storeUrl': null},
      });

      expect(minimum.ios, isNull);
    });
  });

  group('MinVersion.forPlatform', () {
    final minimum = MinVersion.fromJson({
      'android': {'minBuild': 5, 'storeUrl': null},
      'ios': {'minBuild': 9, 'storeUrl': null},
    });

    test('picks the rule of the running platform', () {
      expect(minimum.forPlatform(TargetPlatform.android)?.minBuild, 5);
      expect(minimum.forPlatform(TargetPlatform.iOS)?.minBuild, 9);
    });

    test('has no rule for any other platform', () {
      expect(minimum.forPlatform(TargetPlatform.windows), isNull);
    });
  });
}
