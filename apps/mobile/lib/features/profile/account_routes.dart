import 'package:go_router/go_router.dart';
import 'package:mobile/features/profile/presentation/screens/security/authenticator_setup_screen.dart';
import 'package:mobile/features/profile/presentation/screens/security/security_screen.dart';

/// Paths of the Account screens, reached from the Profile tab.
class AccountRoutes {
  AccountRoutes._();

  static const security = '/account/security';
  static const authenticatorSetup = '/account/security/authenticator';
}

/// The Account routes, spread into the app router's route list. Signed-in
/// only: the router's redirect sends anyone else to sign-in.
final List<RouteBase> accountRoutes = [
  GoRoute(
    path: AccountRoutes.security,
    builder: (context, state) => const SecurityScreen(),
  ),
  GoRoute(
    path: AccountRoutes.authenticatorSetup,
    builder: (context, state) => const AuthenticatorSetupScreen(),
  ),
];
