import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/navigation/app_router.dart';
import 'package:mobile/features/profile/data/client_profile.dart';

ClientProfile _profile({
  bool isComplete = true,
  bool privacyConsentRequired = false,
}) => ClientProfile(
  name: 'Test Mobile',
  isComplete: isComplete,
  privacyConsentRequired: privacyConsentRequired,
);

String? _redirect(
  String location, {
  bool authenticated = true,
  ProfileGate gate = ProfileGate.open,
}) => appRedirect(
  location: location,
  onboardingDone: true,
  sessionChecked: true,
  authenticated: authenticated,
  profileGate: gate,
);

void main() {
  group('profileGateFor', () {
    test('a profile that is still loading holds the user back', () {
      expect(
        profileGateFor(const AsyncLoading<ClientProfile?>()),
        ProfileGate.checking,
      );
    });

    test('nothing to check, or a failed check, lets the user in', () {
      expect(
        profileGateFor(const AsyncData<ClientProfile?>(null)),
        ProfileGate.open,
      );
      expect(
        profileGateFor(AsyncError<ClientProfile?>('x', StackTrace.empty)),
        ProfileGate.open,
      );
    });

    test('an incomplete profile needs the form', () {
      expect(
        profileGateFor(AsyncData(_profile(isComplete: false))),
        ProfileGate.needsProfile,
      );
    });

    test('missing consent is asked before the form', () {
      expect(
        profileGateFor(
          AsyncData(_profile(isComplete: false, privacyConsentRequired: true)),
        ),
        ProfileGate.needsPrivacyConsent,
      );
    });

    test('a complete profile with consent lets the user in', () {
      expect(profileGateFor(AsyncData(_profile())), ProfileGate.open);
    });
  });

  group('appRedirect with the profile gate', () {
    test('an incomplete profile is sent to the form from anywhere', () {
      const gate = ProfileGate.needsProfile;
      expect(_redirect(AppRoutes.home, gate: gate), AppRoutes.completeProfile);
      expect(_redirect(AppRoutes.login, gate: gate), AppRoutes.completeProfile);
      expect(_redirect(AppRoutes.completeProfile, gate: gate), isNull);
    });

    test('missing consent is sent to the Privacy Notice', () {
      const gate = ProfileGate.needsPrivacyConsent;
      expect(_redirect(AppRoutes.home, gate: gate), AppRoutes.privacyConsent);
      expect(_redirect(AppRoutes.privacyConsent, gate: gate), isNull);
    });

    test('while the profile loads the user waits on the startup screen', () {
      const gate = ProfileGate.checking;
      expect(_redirect(AppRoutes.home, gate: gate), AppRoutes.startup);
      expect(_redirect(AppRoutes.startup, gate: gate), isNull);
    });

    test('once the gate is open the user leaves the gate screens', () {
      expect(_redirect(AppRoutes.completeProfile), AppRoutes.home);
      expect(_redirect(AppRoutes.privacyConsent), AppRoutes.home);
      expect(_redirect(AppRoutes.startup), AppRoutes.home);
      expect(_redirect(AppRoutes.home), isNull);
    });

    test('a signed-out user is never held by the gate', () {
      expect(
        _redirect(
          AppRoutes.home,
          authenticated: false,
          gate: ProfileGate.needsProfile,
        ),
        AppRoutes.login,
      );
      expect(
        _redirect(AppRoutes.completeProfile, authenticated: false),
        AppRoutes.login,
      );
    });
  });
}
