import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/account_deletion/data/account_deletion_repository.dart';

void main() {
  test('reads the delete account rules from the server', () {
    final info = AccountDeletionInfo.fromJson({
      'allowed': true,
      'hasPassword': false,
      'recentSignInMinutes': 10,
    });
    expect(info.allowed, isTrue);
    expect(info.hasPassword, isFalse);
    expect(info.recentSignInMinutes, 10);
  });

  test('treats a missing or odd answer as not allowed', () {
    final info = AccountDeletionInfo.fromJson({'recentSignInMinutes': 'x'});
    expect(info.allowed, isFalse);
    expect(info.hasPassword, isFalse);
    expect(info.recentSignInMinutes, 10);
  });
}
