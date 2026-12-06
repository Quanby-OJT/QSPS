import 'package:go_router/go_router.dart';
import 'package:mobile/core/navigation/app_page.dart';
import 'package:mobile/features/profile/presentation/screens/edit_profile_screen.dart';
import 'package:mobile/features/profile/presentation/screens/mobile_number_screen.dart';
import 'package:mobile/features/profile/presentation/screens/security/authenticator_setup_screen.dart';
import 'package:mobile/features/profile/presentation/screens/security/change_password_screen.dart';
import 'package:mobile/features/profile/presentation/screens/security/security_screen.dart';

/// Paths of the Account screens, reached from the Profile tab.
class AccountRoutes {
  AccountRoutes._();

  static const editProfile = '/account/profile';
  static const changePassword = '/account/password';
  static const mobile = '/account/mobile';
  static const security = '/account/security';
  static const authenticatorSetup = '/account/security/authenticator';
}

/// The Account routes, spread into the app router's route list. Signed-in
/// only: the router's redirect sends anyone else to sign-in.
final List<RouteBase> accountRoutes = [
  GoRoute(
    path: AccountRoutes.editProfile,
    pageBuilder: appPageBuilder((context, state) => const EditProfileScreen()),
  ),
  GoRoute(
    path: AccountRoutes.changePassword,
    pageBuilder: appPageBuilder(
      (context, state) => const ChangePasswordScreen(),
    ),
  ),
  GoRoute(
    path: AccountRoutes.mobile,
    pageBuilder: appPageBuilder((context, state) => const MobileNumberScreen()),
  ),
  GoRoute(
    path: AccountRoutes.security,
    pageBuilder: appPageBuilder((context, state) => const SecurityScreen()),
  ),
  GoRoute(
    path: AccountRoutes.authenticatorSetup,
    pageBuilder: appPageBuilder(
      (context, state) => const AuthenticatorSetupScreen(),
    ),
  ),
];
