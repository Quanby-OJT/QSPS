import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/constants/privacy_notice_constants.dart';

/// The mobile copy of the Privacy Notice must match the web app and the
/// backend: a sign-up with a different version is refused, and a different
/// text would show users wording they did not agree to.
///
/// `flutter test` runs from apps/mobile, so the repo root is two levels up.
void main() {
  test('version matches PRIVACY_NOTICE_VERSION in the contracts package', () {
    final source = File(
      '../../packages/contracts/src/common/privacy-notice.ts',
    ).readAsStringSync();
    final match = RegExp(
      r'PRIVACY_NOTICE_VERSION = "([^"]+)"',
    ).firstMatch(source);

    expect(match, isNotNull);
    expect(PrivacyNoticeConstants.version, match!.group(1));
  });

  test('text matches PRIVACY_NOTICE_TEXT in the web app', () {
    final source = File(
      '../../apps/web/features/auth/privacy-notice/lib/privacy-notice.ts',
    ).readAsStringSync();
    final match = RegExp(
      r'PRIVACY_NOTICE_TEXT =\s*"([^"]+)"',
    ).firstMatch(source);

    expect(match, isNotNull);
    expect(PrivacyNoticeConstants.text, match!.group(1));
  });
}
