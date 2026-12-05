import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/navigation/app_router.dart';
import 'package:mobile/core/theme/theme_provider.dart';
import 'package:mobile/core/widgets/demo_mode_banner.dart';
import 'package:mobile/features/push/presentation/providers/push_providers.dart';
import 'package:mobile/shared/widgets/app_toast.dart';

/// Root widget for the application.
///
/// [AppToast.messengerKey] is the app-wide messenger, so a toast can show
/// even after the screen that asked for it has gone.
/// Uses [GoRouter] for declarative routing with redirect logic based on
/// onboarding completion and authentication state.
class App extends ConsumerWidget {
  const App({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final mode = ref.watch(themeModeProvider);
    final light = ref.watch(lightThemeProvider);
    final dark = ref.watch(darkThemeProvider);
    final router = ref.watch(appRouterProvider);
    // MOB-5: push registration, foreground display and tap navigation.
    ref.watch(pushBootstrapProvider);

    return MaterialApp.router(
      title: 'QSPS',
      debugShowCheckedModeBanner: false,
      scaffoldMessengerKey: AppToast.messengerKey,
      themeMode: mode,
      theme: light,
      darkTheme: dark,
      routerConfig: router,
      // The demo-mode banner sits above every screen while the server is a demo.
      builder: (context, child) =>
          DemoModeFrame(child: child ?? const SizedBox.shrink()),
    );
  }
}
