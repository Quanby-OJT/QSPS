import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/profile/data/account_failure.dart';
import 'package:mobile/shared/utils/app_error_message.dart';

import 'account_fakes.dart';

void main() {
  group('accountFailureFrom', () {
    test('a known code wins over the status', () {
      final failure = accountFailureFrom(
        refused(400, {'code': 'INVALID_PASSWORD', 'message': 'Invalid'}),
        byCode: const {'INVALID_PASSWORD': 'wrong'},
        byStatus: const {400: 'status'},
      );
      expect(failure.message, 'wrong');
      expect(failure.status, 400);
    });

    test('a known server sentence maps to fixed text', () {
      final failure = accountFailureFrom(
        refused(400, {'message': 'Your password is incorrect'}),
        byMessage: const {'Your password is incorrect': 'fixed'},
      );
      expect(failure.message, 'fixed');
    });

    test('unknown server text is never shown', () {
      final failure = accountFailureFrom(
        refused(400, {'message': 'Internal detail at db.example:5432'}),
      );
      expect(failure.message, AppErrorText.badInput);
    });

    test('status text, then the app-wide fallback', () {
      expect(
        accountFailureFrom(refused(429), byStatus: const {429: 'slow'}).message,
        'slow',
      );
      expect(accountFailureFrom(refused(500)).message, AppErrorText.server);
    });

    test('connection problems use the app-wide text', () {
      expect(accountFailureFrom(offline()).message, AppErrorText.offline);
      expect(
        accountFailureFrom(TimeoutException('x')).message,
        AppErrorText.timeout,
      );
    });

    test('an AccountFailure passes through', () {
      const failure = AccountFailure('kept');
      expect(accountFailureFrom(failure), same(failure));
    });
  });

  group('twoFactorSettingsFailure', () {
    test('staff refusal, wrong code, wrong password', () {
      expect(
        twoFactorSettingsFailure(
          refused(403, {
            'message':
                'Two-factor authentication is required for staff accounts '
                'and cannot be turned off.',
          }),
        ).message,
        AccountErrorText.twoFactorStaff,
      );
      expect(
        twoFactorSettingsFailure(
          refused(401, {'code': 'INVALID_CODE'}),
        ).message,
        AccountErrorText.twoFactorWrongCode,
      );
      expect(
        twoFactorSettingsFailure(
          refused(400, {'code': 'INVALID_PASSWORD'}),
        ).message,
        AccountErrorText.wrongPassword,
      );
      expect(
        twoFactorSettingsFailure(refused(403)).message,
        AccountErrorText.twoFactorForbidden,
      );
    });
  });
}
