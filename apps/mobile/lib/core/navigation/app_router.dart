import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';
import 'package:mobile/core/constants/posthog_constants.dart';
import 'package:mobile/core/constants/sentry_constants.dart';
import 'package:mobile/core/debug/design_system_screen.dart';
import 'package:mobile/core/navigation/app_page.dart';
import 'package:mobile/core/widgets/startup_screen.dart';
import 'package:mobile/features/announcements/presentation/providers/announcement_flow_provider.dart';
import 'package:mobile/features/announcements/presentation/screens/announcement_screen.dart';
import 'package:mobile/features/app_version/presentation/providers/version_gate_provider.dart';
import 'package:mobile/features/app_version/presentation/screens/update_required_screen.dart';
import 'package:mobile/features/account_deletion/presentation/screens/delete_account_screen.dart';
import 'package:mobile/features/auth/presentation/providers/app_lock_provider.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/auth/presentation/screens/check_email_screen.dart';
import 'package:mobile/features/auth/presentation/screens/forgot_password_screen.dart';
import 'package:mobile/features/auth/presentation/screens/login_screen.dart';
import 'package:mobile/features/auth/presentation/screens/register_screen.dart';
import 'package:mobile/features/auth/presentation/screens/two_factor_screen.dart';
import 'package:mobile/features/auth/presentation/screens/unlock_screen.dart';
import 'package:mobile/features/bookings/presentation/providers/reschedule_controller.dart';
import 'package:mobile/features/bookings/presentation/screens/booking_wizard_screen.dart';
import 'package:mobile/features/bookings/presentation/screens/reschedule_screen.dart';
import 'package:mobile/features/expedite/expedite_routes.dart';
import 'package:mobile/features/payments/data/checkout_navigation.dart';
import 'package:mobile/features/payments/presentation/providers/pay_controller.dart';
import 'package:mobile/features/payments/presentation/screens/checkout_browser_screen.dart';
import 'package:mobile/features/payments/presentation/screens/payment_return_screen.dart';
import 'package:mobile/features/payments/presentation/screens/payment_screen.dart';
import 'package:mobile/features/history/presentation/screens/document_screen.dart';
import 'package:mobile/features/history/presentation/screens/documents_screen.dart';
import 'package:mobile/features/history/presentation/screens/transaction_detail_screen.dart';
import 'package:mobile/features/history/presentation/screens/transactions_screen.dart';
import 'package:mobile/features/verification/presentation/screens/scanner_screen.dart';
import 'package:mobile/features/verification/presentation/screens/verification_screen.dart';
import 'package:mobile/features/verification/presentation/screens/verify_by_number_screen.dart';
import 'package:mobile/features/payments/presentation/screens/receipt_screen.dart';
import 'package:mobile/features/support/presentation/screens/help_screen.dart';
import 'package:mobile/features/home/presentation/screens/home_screen.dart';
import 'package:mobile/features/profile/account_routes.dart';
import 'package:mobile/features/profile/data/client_profile.dart';
import 'package:mobile/features/profile/presentation/providers/client_profile_provider.dart';
import 'package:mobile/features/profile/presentation/screens/complete_profile_screen.dart';
import 'package:mobile/features/profile/presentation/screens/privacy_consent_screen.dart';
import 'package:mobile/features/onboarding/presentation/providers/onboarding_provider.dart';
import 'package:mobile/features/onboarding/presentation/screens/onboarding_screen.dart';
import 'package:mobile/services/analytics/analytics_screens.dart';
import 'package:posthog_flutter/posthog_flutter.dart';
import 'package:sentry_flutter/sentry_flutter.dart';
import 'package:mobile/shared/widgets/app_text.dart';

part 'app_router.g.dart';

/// Named route paths used across the app.
class AppRoutes {
  AppRoutes._();

  static const onboarding = '/onboarding';
  static const login = '/login';
  static const register = '/register';
  static const checkEmail = '/check-email';
  static const twoFactor = '/two-factor';
  static const forgotPassword = '/forgot-password';
  static const completeProfile = '/complete-profile';
  static const privacyConsent = '/privacy-consent';
  static const announcement = '/announcement';
  static const updateRequired = '/update-required';
  static const unlock = '/unlock';
  static const help = '/help';
  static const deleteAccount = '/delete-account';
  static const book = '/book';
  static const reschedule = '/reschedule';
  static const pay = '/pay';
  static const checkout = '/checkout';
  static const receipt = '/receipt';
  static const transactions = '/transactions';
  static const transactionDetail = '/transactions/:bookingId';
  static const documents = '/documents';
  static const document = '/document';
  static const scan = '/scan';
  static const verifyByNumber = '/scan/type';
  static const verification = '/verification';
  static String transaction(int bookingId) => '/transactions/$bookingId';

  /// Debug builds only: every design-system component in light and dark.
  static const designSystem = '/design-system';

  /// Also the address the app claims as a return link after paying.
  static const paymentReturn = kPaymentReturnPath;
  static const home = '/';

  /// Shown only until the launch's first session check answers.
  static const startup = '/startup';
}

/// What a signed-in user must do before the app opens (MOB-1).
enum ProfileGate {
  /// Nothing is in the way.
  open,

  /// The profile is still being fetched.
  checking,

  /// The Privacy Notice has to be accepted first.
  needsPrivacyConsent,

  /// The profile form has to be filled in.
  needsProfile,
}

/// Turns the fetched profile into the [ProfileGate] the router acts on.
///
/// A failed fetch and "no profile" both count as open: the server refuses
/// whatever needs a complete profile, so the app does not block every screen.
ProfileGate profileGateFor(AsyncValue<ClientProfile?> profile) {
  if (profile.isLoading) return ProfileGate.checking;
  final value = profile.value;
  if (value == null) return ProfileGate.open;
  if (value.privacyConsentRequired) return ProfileGate.needsPrivacyConsent;
  if (!value.isComplete) return ProfileGate.needsProfile;
  return ProfileGate.open;
}

/// Where the router sends [location], or `null` to stay.
///
/// [sessionChecked] is whether the launch's first session check has answered.
/// Until it has, signed in and signed out cannot be told apart, so the app
/// waits on [AppRoutes.startup] instead of guessing /login. Later loading
/// states (sign-in, sign-out) count as signed out, as before: sign-out relies
/// on /login showing at once.
String? appRedirect({
  required String location,
  required bool onboardingDone,
  required bool sessionChecked,
  required bool authenticated,
  ProfileGate profileGate = ProfileGate.open,
  AnnouncementPhase announcementPhase = AnnouncementPhase.idle,
  AppLockPhase appLock = AppLockPhase.unlocked,
  VersionPhase versionPhase = VersionPhase.idle,
}) {
  final isOnOnboarding = location == AppRoutes.onboarding;
  final isOnStartup = location == AppRoutes.startup;
  final isOnHelp = location == AppRoutes.help;
  final isOnAuthRoute =
      location == AppRoutes.login ||
      location == AppRoutes.register ||
      location == AppRoutes.checkEmail ||
      location == AppRoutes.twoFactor ||
      location == AppRoutes.forgotPassword;
  final isOnProfileGateRoute =
      location == AppRoutes.completeProfile ||
      location == AppRoutes.privacyConsent;

  // 0. This build is older than the oldest one BOQ allows (MOB-6): nothing
  // else opens until the app is updated. A check that is still running, or
  // that could not be answered, holds nobody back.
  if (versionPhase == VersionPhase.outdated) {
    return location == AppRoutes.updateRequired
        ? null
        : AppRoutes.updateRequired;
  }
  if (location == AppRoutes.updateRequired) return AppRoutes.startup;

  // 1. Not done with onboarding → force onboarding. It needs no session.
  if (!onboardingDone) {
    return isOnOnboarding ? null : AppRoutes.onboarding;
  }

  // 2. First session check still running → wait on the startup screen.
  if (!sessionChecked) {
    return isOnStartup ? null : AppRoutes.startup;
  }

  // 2a. Signed in from a saved session and the user turned on fingerprint /
  // face unlock: nothing opens until the check is passed.
  if (authenticated) {
    switch (appLock) {
      case AppLockPhase.idle:
      case AppLockPhase.checking:
        return isOnStartup ? null : AppRoutes.startup;
      case AppLockPhase.locked:
        return location == AppRoutes.unlock ? null : AppRoutes.unlock;
      case AppLockPhase.unlocked:
        break;
    }
  }

  // 2b. Signed in, but the profile is not ready: wait for it, or send the user
  // to the screen that finishes it. Signed-out users are never held here.
  if (authenticated) {
    switch (profileGate) {
      case ProfileGate.checking:
        return isOnStartup ? null : AppRoutes.startup;
      case ProfileGate.needsPrivacyConsent:
        return location == AppRoutes.privacyConsent
            ? null
            : AppRoutes.privacyConsent;
      case ProfileGate.needsProfile:
        return location == AppRoutes.completeProfile
            ? null
            : AppRoutes.completeProfile;
      case ProfileGate.open:
        break;
    }
  }

  // 2c. Signed out on a launch that began signed out: show the active
  // announcement before sign-in (AUTH-4). It waits for the server's answer on
  // the startup screen, and a failed answer counts as "none".
  if (!authenticated) {
    switch (announcementPhase) {
      case AnnouncementPhase.checking:
        return isOnStartup ? null : AppRoutes.startup;
      case AnnouncementPhase.pending:
        return location == AppRoutes.announcement
            ? null
            : AppRoutes.announcement;
      case AnnouncementPhase.idle:
      case AnnouncementPhase.done:
        break;
    }
  }

  // 3. Done with onboarding or startup → wherever the session says.
  if (isOnOnboarding || isOnStartup) {
    return authenticated ? AppRoutes.home : AppRoutes.login;
  }

  // 4. Not authenticated → force login (except register).
  if (!authenticated) {
    return isOnAuthRoute || isOnHelp ? null : AppRoutes.login;
  }

  // 5. Authenticated but on auth route → go home.
  if (isOnAuthRoute ||
      isOnProfileGateRoute ||
      location == AppRoutes.announcement ||
      location == AppRoutes.unlock) {
    return AppRoutes.home;
  }

  return null;
}

/// Provides the [GoRouter] instance configured with redirect logic
/// based on onboarding and authentication state.
///
/// Uses [refreshListenable] so the **same** GoRouter instance re-evaluates
/// its redirect whenever auth or onboarding state changes, instead of
/// recreating the router (which would not trigger a navigation).
@Riverpod(keepAlive: true)
GoRouter appRouter(Ref ref) {
  // A notifier that fires whenever auth or onboarding state changes,
  // telling GoRouter to re-run its redirect callback.
  final refreshNotifier = ValueNotifier<int>(0);

  // Whether the launch's first session check has answered (with a session, no
  // session, or an error). Set once and never cleared: later loading states
  // are sign-in and sign-out, which keep their old handling.
  var sessionChecked = !ref.read(authStateProvider).isLoading;

  // MOB-1: true while the signed-in session came from the device (a saved
  // session), not from typing a password. Only then is the app locked behind
  // fingerprint / face unlock, so a user who just signed in is never asked.
  var restoredLaunch = false;

  void restoreLock(String userId) {
    restoredLaunch = true;
    Future.microtask(() => ref.read(appLockProvider.notifier).evaluate(userId));
  }

  final initialSession = ref.read(authStateProvider).value;
  if (sessionChecked && initialSession != null) {
    restoreLock(initialSession.user.id);
  }

  // AUTH-4: a launch whose first session check ends signed out asks whether an
  // announcement is showing. Started in a microtask because a provider may not
  // change another provider while it is still being built.
  void beginAnnouncement() {
    Future.microtask(() => ref.read(announcementFlowProvider.notifier).begin());
  }

  if (sessionChecked && ref.read(authStateProvider).value == null) {
    beginAnnouncement();
  }

  ref.listen(authStateProvider, (_, next) {
    if (next.value == null) restoredLaunch = false;
    if (!next.isLoading) {
      if (!sessionChecked) {
        final session = next.value;
        if (session == null) {
          beginAnnouncement();
        } else {
          restoreLock(session.user.id);
        }
      }
      sessionChecked = true;
    }
    refreshNotifier.value++;
  });
  ref.listen(hasCompletedOnboardingProvider, (_, _) {
    refreshNotifier.value++;
  });
  ref.listen(clientProfileProvider, (_, _) {
    refreshNotifier.value++;
  });
  ref.listen(appLockProvider, (_, _) {
    refreshNotifier.value++;
  });
  ref.listen(announcementFlowProvider, (_, _) {
    refreshNotifier.value++;
  });
  ref.listen(versionGateProvider, (_, _) {
    refreshNotifier.value++;
  });

  // MOB-6: ask whether this build is still allowed. Started in a microtask
  // because a provider may not change another provider while it is built.
  Future.microtask(() => ref.read(versionGateProvider.notifier).begin());

  final router = GoRouter(
    initialLocation: AppRoutes.home,
    debugLogDiagnostics: true,
    refreshListenable: refreshNotifier,
    // Route names become navigation breadcrumbs, so a crash report shows the
    // screens the user passed through, and PostHog screen views. Each
    // observer exists only in a build with its own defines; with neither, the
    // list is empty and no observer is constructed at all.
    observers: [
      if (SentryConstants.isEnabled) SentryNavigatorObserver(),
      if (PosthogConstants.isEnabled)
        PosthogObserver(nameExtractor: AnalyticsScreens.nameFor),
    ],
    redirect: (context, state) {
      final authState = ref.read(authStateProvider);
      return appRedirect(
        location: state.matchedLocation,
        onboardingDone: ref.read(hasCompletedOnboardingProvider),
        sessionChecked: sessionChecked,
        authenticated: !authState.isLoading && authState.value != null,
        profileGate: profileGateFor(ref.read(clientProfileProvider)),
        announcementPhase: ref.read(announcementFlowProvider).phase,
        versionPhase: ref.read(versionGateProvider).phase,
        appLock: restoredLaunch
            ? ref.read(appLockProvider)
            : AppLockPhase.unlocked,
      );
    },
    routes: [
      GoRoute(
        path: AppRoutes.startup,
        pageBuilder: (context, state) => appPage(state, const StartupScreen()),
      ),
      GoRoute(
        path: AppRoutes.onboarding,
        pageBuilder: (context, state) =>
            appPage(state, const OnboardingScreen()),
      ),
      GoRoute(
        path: AppRoutes.login,
        pageBuilder: (context, state) => appPage(state, const LoginScreen()),
      ),
      GoRoute(
        path: AppRoutes.register,
        pageBuilder: (context, state) => appPage(state, const RegisterScreen()),
      ),
      GoRoute(
        path: AppRoutes.checkEmail,
        pageBuilder: (context, state) {
          final email = state.extra;
          return appPage(
            state,
            CheckEmailScreen(email: email is String ? email : null),
          );
        },
      ),
      GoRoute(
        path: AppRoutes.unlock,
        pageBuilder: (context, state) => appPage(state, const UnlockScreen()),
      ),
      GoRoute(
        path: AppRoutes.deleteAccount,
        pageBuilder: (context, state) =>
            appPage(state, const DeleteAccountScreen()),
      ),
      GoRoute(
        path: AppRoutes.help,
        pageBuilder: (context, state) => appPage(state, const HelpScreen()),
      ),
      GoRoute(
        path: AppRoutes.book,
        pageBuilder: appPageBuilder(
          (context, state) => const BookingWizardScreen(),
        ),
      ),
      GoRoute(
        path: AppRoutes.reschedule,
        pageBuilder: appPageBuilder((context, state) {
          final args = state.extra;
          if (args is! RescheduleArgs) {
            return const Scaffold(
              body: Center(child: AppText(AppString.nothingToReschedule)),
            );
          }
          return RescheduleScreen(args: args);
        }),
      ),
      GoRoute(
        path: AppRoutes.pay,
        pageBuilder: appPageBuilder((context, state) {
          final args = state.extra;
          if (args is! PayArgs) {
            return const Scaffold(
              body: Center(child: AppText(AppString.nothingToPay)),
            );
          }
          return PaymentScreen(args: args);
        }),
      ),
      GoRoute(
        path: AppRoutes.checkout,
        pageBuilder: appPageBuilder((context, state) {
          final args = state.extra;
          if (args is! CheckoutArgs) {
            return const Scaffold(
              body: Center(child: AppText(AppString.nothingToPay)),
            );
          }
          return CheckoutBrowserScreen(args: args);
        }),
      ),
      GoRoute(
        path: AppRoutes.receipt,
        pageBuilder: appPageBuilder((context, state) {
          final args = state.extra;
          if (args is! ReceiptArgs) {
            return const Scaffold(
              body: Center(child: AppText(AppString.noEReceiptToShow)),
            );
          }
          return ReceiptScreen(args: args);
        }),
      ),
      ...expediteRoutes,
      GoRoute(
        path: AppRoutes.scan,
        pageBuilder: appPageBuilder((context, state) => const ScannerScreen()),
      ),
      GoRoute(
        path: AppRoutes.verifyByNumber,
        pageBuilder: appPageBuilder(
          (context, state) => const VerifyByNumberScreen(),
        ),
      ),
      GoRoute(
        path: AppRoutes.verification,
        pageBuilder: appPageBuilder((context, state) {
          final args = state.extra;
          if (args is! VerificationArgs) {
            return const Scaffold(
              body: Center(child: AppText(AppString.nothingToVerify)),
            );
          }
          return VerificationScreen(args: args);
        }),
      ),
      GoRoute(
        path: AppRoutes.documents,
        pageBuilder: appPageBuilder(
          (context, state) => const DocumentsScreen(),
        ),
      ),
      GoRoute(
        path: AppRoutes.document,
        pageBuilder: appPageBuilder((context, state) {
          final args = state.extra;
          if (args is! DocumentArgs) {
            return const Scaffold(
              body: Center(child: AppText(AppString.noDocumentToShow)),
            );
          }
          return DocumentScreen(args: args);
        }),
      ),
      GoRoute(
        path: AppRoutes.transactions,
        pageBuilder: appPageBuilder(
          (context, state) => const TransactionsScreen(),
        ),
      ),
      GoRoute(
        path: AppRoutes.transactionDetail,
        pageBuilder: appPageBuilder((context, state) {
          final bookingId = int.tryParse(
            state.pathParameters['bookingId'] ?? '',
          );
          if (bookingId == null) {
            return const Scaffold(
              body: Center(child: AppText(AppString.bookingNotFound)),
            );
          }
          return TransactionDetailScreen(bookingId: bookingId);
        }),
      ),
      GoRoute(
        path: AppRoutes.paymentReturn,
        pageBuilder: appPageBuilder(
          (context, state) => PaymentReturnScreen(
            paymentId: paymentIdFrom(state.uri.queryParameters['paymentId']),
          ),
        ),
      ),
      GoRoute(
        path: AppRoutes.announcement,
        pageBuilder: (context, state) =>
            appPage(state, const AnnouncementScreen()),
      ),
      GoRoute(
        path: AppRoutes.updateRequired,
        pageBuilder: (context, state) =>
            appPage(state, const UpdateRequiredScreen()),
      ),
      GoRoute(
        path: AppRoutes.completeProfile,
        pageBuilder: appPageBuilder(
          (context, state) => const CompleteProfileScreen(),
        ),
      ),
      GoRoute(
        path: AppRoutes.privacyConsent,
        pageBuilder: appPageBuilder(
          (context, state) => const PrivacyConsentScreen(),
        ),
      ),
      GoRoute(
        path: AppRoutes.twoFactor,
        pageBuilder: appPageBuilder(
          (context, state) => const TwoFactorScreen(),
        ),
      ),
      GoRoute(
        path: AppRoutes.forgotPassword,
        pageBuilder: (context, state) =>
            appPage(state, const ForgotPasswordScreen()),
      ),
      GoRoute(
        path: AppRoutes.home,
        pageBuilder: (context, state) => appPage(state, const HomeScreen()),
      ),
      ...accountRoutes,
      if (kDebugMode)
        GoRoute(
          path: AppRoutes.designSystem,
          pageBuilder: (context, state) =>
              appPage(state, const DesignSystemScreen()),
        ),
    ],
    errorBuilder: (context, state) =>
        Scaffold(body: Center(child: Text('Page not found: ${state.uri}'))),
  );

  ref.onDispose(() {
    refreshNotifier.dispose();
    router.dispose();
  });

  return router;
}
