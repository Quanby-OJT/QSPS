import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/navigation/app_router.dart';
import 'package:mobile/features/announcements/presentation/providers/announcement_flow_provider.dart';

String? _redirect(
  String location, {
  bool authenticated = false,
  bool onboardingDone = true,
  AnnouncementPhase phase = AnnouncementPhase.idle,
}) => appRedirect(
  location: location,
  onboardingDone: onboardingDone,
  sessionChecked: true,
  authenticated: authenticated,
  announcementPhase: phase,
);

void main() {
  group('announcement before sign-in', () {
    test('while the server is asked, the user waits on the startup screen', () {
      expect(
        _redirect(AppRoutes.startup, phase: AnnouncementPhase.checking),
        isNull,
      );
      expect(
        _redirect(AppRoutes.login, phase: AnnouncementPhase.checking),
        AppRoutes.startup,
      );
    });

    test('an active announcement is shown before sign-in', () {
      const phase = AnnouncementPhase.pending;
      expect(
        _redirect(AppRoutes.startup, phase: phase),
        AppRoutes.announcement,
      );
      expect(_redirect(AppRoutes.login, phase: phase), AppRoutes.announcement);
      expect(_redirect(AppRoutes.announcement, phase: phase), isNull);
    });

    test('after Continue the user goes to sign-in', () {
      expect(
        _redirect(AppRoutes.announcement, phase: AnnouncementPhase.done),
        AppRoutes.login,
      );
      expect(
        _redirect(AppRoutes.startup, phase: AnnouncementPhase.done),
        AppRoutes.login,
      );
      expect(_redirect(AppRoutes.login, phase: AnnouncementPhase.done), isNull);
    });

    test('a launch that never asked behaves as before', () {
      expect(_redirect(AppRoutes.startup), AppRoutes.login);
      expect(_redirect(AppRoutes.login), isNull);
      expect(_redirect(AppRoutes.register), isNull);
    });

    test('onboarding still comes first', () {
      expect(
        _redirect(
          AppRoutes.login,
          onboardingDone: false,
          phase: AnnouncementPhase.pending,
        ),
        AppRoutes.onboarding,
      );
    });

    test('a signed-in user is never held by the announcement', () {
      expect(
        _redirect(
          AppRoutes.home,
          authenticated: true,
          phase: AnnouncementPhase.pending,
        ),
        isNull,
      );
      expect(
        _redirect(AppRoutes.announcement, authenticated: true),
        AppRoutes.home,
      );
    });
  });
}
