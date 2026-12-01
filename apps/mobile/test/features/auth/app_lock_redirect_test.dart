import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/navigation/app_router.dart';
import 'package:mobile/features/auth/presentation/providers/app_lock_provider.dart';

String? _redirect(
  String location, {
  bool authenticated = true,
  AppLockPhase lock = AppLockPhase.unlocked,
}) => appRedirect(
  location: location,
  onboardingDone: true,
  sessionChecked: true,
  authenticated: authenticated,
  appLock: lock,
);

void main() {
  group('app lock gate', () {
    test('while the choice is read the user waits on the startup screen', () {
      expect(
        _redirect(AppRoutes.home, lock: AppLockPhase.idle),
        AppRoutes.startup,
      );
      expect(
        _redirect(AppRoutes.home, lock: AppLockPhase.checking),
        AppRoutes.startup,
      );
      expect(_redirect(AppRoutes.startup, lock: AppLockPhase.checking), isNull);
    });

    test('a locked app shows the lock screen from anywhere', () {
      const lock = AppLockPhase.locked;
      expect(_redirect(AppRoutes.home, lock: lock), AppRoutes.unlock);
      expect(_redirect(AppRoutes.startup, lock: lock), AppRoutes.unlock);
      expect(_redirect(AppRoutes.unlock, lock: lock), isNull);
    });

    test('once unlocked the user leaves the lock screen', () {
      expect(_redirect(AppRoutes.unlock), AppRoutes.home);
      expect(_redirect(AppRoutes.home), isNull);
    });

    test('the lock comes before the profile gate', () {
      expect(
        appRedirect(
          location: AppRoutes.home,
          onboardingDone: true,
          sessionChecked: true,
          authenticated: true,
          profileGate: ProfileGate.needsProfile,
          appLock: AppLockPhase.locked,
        ),
        AppRoutes.unlock,
      );
    });

    test('a signed-out user is never held by the lock', () {
      expect(
        _redirect(
          AppRoutes.home,
          authenticated: false,
          lock: AppLockPhase.locked,
        ),
        AppRoutes.login,
      );
      expect(
        _redirect(AppRoutes.unlock, authenticated: false),
        AppRoutes.login,
      );
    });
  });
}
