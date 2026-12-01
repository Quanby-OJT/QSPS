import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/profile/data/client_profile.dart';

void main() {
  group('ClientProfile.fromJson', () {
    test('reads a complete profile from the API', () {
      final profile = ClientProfile.fromJson({
        'name': 'Test Mobile',
        'email': 'mob1test@example.com',
        'mobile': '09171234567',
        'birthDate': '2000-01-15',
        'nationality': 'Filipino',
        'gender': 'Prefer not to say',
        'profileCompletedAt': '2026-12-01T05:21:00.000Z',
        'isComplete': true,
        'privacyConsentRequired': false,
      });

      expect(profile.name, 'Test Mobile');
      expect(profile.email, 'mob1test@example.com');
      expect(profile.mobile, '09171234567');
      expect(profile.birthDate, '2000-01-15');
      expect(profile.nationality, 'Filipino');
      expect(profile.gender, 'Prefer not to say');
      expect(profile.isComplete, isTrue);
      expect(profile.privacyConsentRequired, isFalse);
    });

    test('a new account has empty fields and is not complete', () {
      final profile = ClientProfile.fromJson({
        'name': 'New User',
        'email': 'new@example.com',
        'mobile': null,
        'birthDate': null,
        'nationality': null,
        'gender': null,
        'profileCompletedAt': null,
        'isComplete': false,
        'privacyConsentRequired': true,
      });

      expect(profile.mobile, isNull);
      expect(profile.birthDate, isNull);
      expect(profile.isComplete, isFalse);
      expect(profile.privacyConsentRequired, isTrue);
    });

    test('missing flags count as false, never as true', () {
      final profile = ClientProfile.fromJson({'name': 'X'});

      expect(profile.isComplete, isFalse);
      expect(profile.privacyConsentRequired, isFalse);
    });
  });
}
