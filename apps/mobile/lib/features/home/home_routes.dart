import 'package:go_router/go_router.dart';
import 'package:mobile/core/navigation/app_page.dart';
import 'package:mobile/features/profile/presentation/screens/profile_screen.dart';

/// Routes the Home shell adds. Spread into the router's route list.
class HomeRoutes {
  HomeRoutes._();

  /// The client's personal details, opened from the Account tab.
  static const profile = '/profile';
}

final List<RouteBase> homeRoutes = [
  GoRoute(
    path: HomeRoutes.profile,
    pageBuilder: (context, state) => appPage(state, const ProfileScreen()),
  ),
];
