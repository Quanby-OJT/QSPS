import 'package:flutter/widgets.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/navigation/app_router.dart';
import 'package:mobile/core/widgets/offline_banner.dart';

/// Opens the booking wizard. Offline, it says booking needs a connection
/// instead (read-only offline mode, R023).
void openBooking(BuildContext context) {
  if (!ensureOnline(context)) return;
  context.push<void>(AppRoutes.book);
}
