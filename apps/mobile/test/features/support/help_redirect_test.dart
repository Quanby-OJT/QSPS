import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/navigation/app_router.dart';

void main() {
  String? redirect({
    required bool authenticated,
    bool onboardingDone = true,
    bool sessionChecked = true,
  }) => appRedirect(
    location: AppRoutes.help,
    onboardingDone: onboardingDone,
    sessionChecked: sessionChecked,
    authenticated: authenticated,
  );

  test('a signed-out visitor can open Help and contact', () {
    expect(redirect(authenticated: false), isNull);
  });

  test('a signed-in user can open Help and contact', () {
    expect(redirect(authenticated: true), isNull);
  });

  test('onboarding and the startup check still come first', () {
    expect(
      redirect(authenticated: false, onboardingDone: false),
      AppRoutes.onboarding,
    );
    expect(
      redirect(authenticated: false, sessionChecked: false),
      AppRoutes.startup,
    );
  });
}
