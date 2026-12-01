import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/profile/presentation/utils/profile_validation.dart';

void main() {
  final today = DateTime(2026, 12, 1);

  group('ProfileValidation.mobile', () {
    test('accepts local and international numbers', () {
      expect(ProfileValidation.mobile('09171234567'), isNull);
      expect(ProfileValidation.mobile('0917 123 4567'), isNull);
      expect(ProfileValidation.mobile('0917-123-4567'), isNull);
      expect(ProfileValidation.mobile('+639171234567'), isNull);
    });

    test('rejects short, long and non-numeric input', () {
      expect(ProfileValidation.mobile(''), isNotNull);
      expect(ProfileValidation.mobile('12345'), isNotNull);
      expect(ProfileValidation.mobile('1234567890123456'), isNotNull);
      expect(ProfileValidation.mobile('0917abc4567'), isNotNull);
    });

    test('normalizeMobile removes spaces and dashes only', () {
      expect(
        ProfileValidation.normalizeMobile(' 0917 123-4567 '),
        '09171234567',
      );
      expect(
        ProfileValidation.normalizeMobile('+63 917 123 4567'),
        '+639171234567',
      );
    });
  });

  group('ProfileValidation.birthDate', () {
    test('accepts a real past date', () {
      expect(ProfileValidation.birthDate('2000-01-15', now: today), isNull);
      expect(ProfileValidation.birthDate('1900-01-01', now: today), isNull);
      expect(ProfileValidation.birthDate('2026-12-01', now: today), isNull);
    });

    test('rejects the wrong format', () {
      expect(ProfileValidation.birthDate('', now: today), isNotNull);
      expect(ProfileValidation.birthDate('01/15/2000', now: today), isNotNull);
      expect(ProfileValidation.birthDate('2000-1-5', now: today), isNotNull);
    });

    test('rejects dates that do not exist', () {
      expect(ProfileValidation.birthDate('2026-02-30', now: today), isNotNull);
      expect(ProfileValidation.birthDate('2001-02-29', now: today), isNotNull);
      expect(ProfileValidation.birthDate('2000-13-01', now: today), isNotNull);
      expect(ProfileValidation.birthDate('2000-00-10', now: today), isNotNull);
    });

    test('accepts 29 February in a leap year', () {
      expect(ProfileValidation.birthDate('2000-02-29', now: today), isNull);
    });

    test('rejects the future and years before 1900', () {
      expect(ProfileValidation.birthDate('2026-12-02', now: today), isNotNull);
      expect(ProfileValidation.birthDate('2099-01-01', now: today), isNotNull);
      expect(ProfileValidation.birthDate('1899-12-31', now: today), isNotNull);
    });
  });

  group('ProfileValidation text fields', () {
    test('name is required and limited to 100 characters', () {
      expect(ProfileValidation.name('Test Mobile'), isNull);
      expect(ProfileValidation.name('   '), isNotNull);
      expect(ProfileValidation.name(null), isNotNull);
      expect(ProfileValidation.name('a' * 101), isNotNull);
      expect(ProfileValidation.name('a' * 100), isNull);
    });

    test('nationality needs 2 to 60 characters', () {
      expect(ProfileValidation.nationality('Filipino'), isNull);
      expect(ProfileValidation.nationality('F'), isNotNull);
      expect(ProfileValidation.nationality('a' * 61), isNotNull);
    });

    test('gender accepts any text up to 50 characters', () {
      for (final option in ProfileValidation.genderOptions) {
        expect(ProfileValidation.gender(option), isNull);
      }
      expect(ProfileValidation.gender('Something else'), isNull);
      expect(ProfileValidation.gender(''), isNotNull);
      expect(ProfileValidation.gender('a' * 51), isNotNull);
    });
  });
}
