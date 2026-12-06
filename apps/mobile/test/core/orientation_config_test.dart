import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

/// The orientation decision (see docs/mobile-ui/DESIGN-SYSTEM.md,
/// Orientation): phones portrait, tablets free.
void main() {
  test(
    'Android asks for portrait (Android 16+ ignores it on large screens)',
    () {
      final manifest = File(
        'android/app/src/main/AndroidManifest.xml',
      ).readAsStringSync();
      expect(manifest, contains('android:screenOrientation="portrait"'));
    },
  );

  test('iPhone is portrait only; iPad keeps every orientation', () {
    final plist = File('ios/Runner/Info.plist').readAsStringSync();
    String block(String key) {
      final start = plist.indexOf('<key>$key</key>');
      expect(start, isNot(-1), reason: key);
      final end = plist.indexOf('</array>', start);
      return plist.substring(start, end);
    }

    final phone = block('UISupportedInterfaceOrientations');
    expect(phone, contains('UIInterfaceOrientationPortrait'));
    expect(phone, isNot(contains('Landscape')));

    final pad = block('UISupportedInterfaceOrientations~ipad');
    expect(pad, contains('UIInterfaceOrientationLandscapeLeft'));
    expect(pad, contains('UIInterfaceOrientationLandscapeRight'));
  });
}
