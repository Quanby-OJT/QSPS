import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/navigation/app_router.dart';
import 'package:mobile/features/app_version/presentation/providers/version_gate_provider.dart';

String? _redirect(
  String location, {
  VersionPhase phase = VersionPhase.done,
  bool onboardingDone = true,
  bool sessionChecked = true,
  bool authenticated = false,
}) {
  return appRedirect(
    location: location,
    onboardingDone: onboardingDone,
    sessionChecked: sessionChecked,
    authenticated: authenticated,
    versionPhase: phase,
  );
}

void main() {
  group('an outdated build', () {
    test('is sent to the update screen from anywhere', () {
      expect(
        _redirect('/login', phase: VersionPhase.outdated),
        AppRoutes.updateRequired,
      );
      expect(
        _redirect('/', phase: VersionPhase.outdated, authenticated: true),
        AppRoutes.updateRequired,
      );
      expect(
        _redirect(
          '/onboarding',
          phase: VersionPhase.outdated,
          onboardingDone: false,
        ),
        AppRoutes.updateRequired,
      );
      expect(
        _redirect(
          '/startup',
          phase: VersionPhase.outdated,
          sessionChecked: false,
        ),
        AppRoutes.updateRequired,
      );
    });

    test('stays on the update screen', () {
      expect(
        _redirect(AppRoutes.updateRequired, phase: VersionPhase.outdated),
        isNull,
      );
    });
  });

  group('an allowed build or an unanswered check', () {
    test('never holds anyone back while the server is still asked', () {
      expect(_redirect('/login', phase: VersionPhase.checking), isNull);
      expect(_redirect('/login', phase: VersionPhase.idle), isNull);
      expect(_redirect('/login'), isNull);
    });

    test('leaves the update screen for the start-up screen', () {
      for (final phase in [
        VersionPhase.idle,
        VersionPhase.checking,
        VersionPhase.done,
      ]) {
        expect(
          _redirect(AppRoutes.updateRequired, phase: phase),
          AppRoutes.startup,
        );
      }
    });
  });
}
