import 'package:go_router/go_router.dart';
import 'package:mobile/core/navigation/app_page.dart';
import 'package:mobile/features/expedite/presentation/screens/expedite_request_form_screen.dart';
import 'package:mobile/features/expedite/presentation/screens/expedite_requests_screen.dart';

/// Where the expedite screens live.
class ExpediteRoutes {
  ExpediteRoutes._();

  /// The client's requests and their status.
  static const requests = '/expedite';

  /// A new request.
  static const newRequest = '/expedite/new';
}

/// The expedite screens, spread into the app's router.
final List<RouteBase> expediteRoutes = [
  GoRoute(
    path: ExpediteRoutes.requests,
    pageBuilder: appPageBuilder(
      (context, state) => const ExpediteRequestsScreen(),
    ),
  ),
  GoRoute(
    path: ExpediteRoutes.newRequest,
    pageBuilder: appPageBuilder(
      (context, state) => const ExpediteRequestFormScreen(),
    ),
  ),
];
