import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/navigation/app_router.dart';
import 'package:mobile/core/navigation/navigation_provider.dart';
import 'package:mobile/features/history/presentation/screens/documents_screen.dart';
import 'package:mobile/features/history/presentation/screens/transactions_screen.dart';
import 'package:mobile/features/home/presentation/home_tabs.dart';
import 'package:mobile/features/home/presentation/widgets/dashboard_tab.dart';
import 'package:mobile/features/home/presentation/widgets/settings_tab.dart';
import 'package:mobile/services/analytics/analytics_screens.dart';
import 'package:mobile/shared/widgets/app_text.dart';
import 'package:mobile/features/bookings/presentation/widgets/book_launcher.dart';

/// The signed-in app: Home, Bookings, Scan, Documents and Account in a bottom
/// navigation bar.
///
/// - Tabs keep their place (scroll position, loaded data) when the user
///   switches away and back. A tab is only built the first time it is opened.
/// - Scan is not a tab: it opens the full-screen scanner on top, and closing
///   the scanner returns to the tab the user was on.
/// - Android back (and the iOS back gesture on screens pushed above) first
///   returns to Home from another tab; on Home it leaves the app.
class HomeScreen extends ConsumerStatefulWidget {
  const HomeScreen({super.key});

  @override
  ConsumerState<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends ConsumerState<HomeScreen> {
  /// Tabs opened at least once; the rest are not built yet.
  final Set<int> _opened = {HomeTabs.home};

  static const _destinations = <NavigationDestination>[
    NavigationDestination(
      icon: Icon(Icons.home_outlined),
      selectedIcon: Icon(Icons.home),
      label: 'Home',
    ),
    NavigationDestination(
      icon: Icon(Icons.event_note_outlined),
      selectedIcon: Icon(Icons.event_note),
      label: 'Bookings',
    ),
    NavigationDestination(
      icon: Icon(Icons.qr_code_scanner),
      label: 'Scan',
      tooltip: 'Scan a QR code',
    ),
    NavigationDestination(
      icon: Icon(Icons.description_outlined),
      selectedIcon: Icon(Icons.description),
      label: 'Documents',
    ),
    NavigationDestination(
      icon: Icon(Icons.person_outline),
      selectedIcon: Icon(Icons.person),
      label: 'Account',
    ),
  ];

  void _select(int index) {
    final current = ref.read(navigationControllerProvider);
    HapticFeedback.selectionClick();
    if (index == HomeTabs.scan) {
      context.push(AppRoutes.scan);
      return;
    }
    if (index == current) return;
    AnalyticsScreens.recordTabTap(index);
    ref.read(navigationControllerProvider.notifier).setTab(index);
  }

  Widget _tab(int index) => switch (index) {
    HomeTabs.bookings => const TransactionsScreen(),
    HomeTabs.documents => const DocumentsScreen(),
    HomeTabs.account => const AccountTab(),
    _ => const DashboardTab(),
  };

  @override
  Widget build(BuildContext context) {
    final selected = ref.watch(navigationControllerProvider);
    _opened.add(selected);

    const stackTabs = [
      HomeTabs.home,
      HomeTabs.bookings,
      HomeTabs.documents,
      HomeTabs.account,
    ];

    return PopScope(
      canPop: selected == HomeTabs.home,
      onPopInvokedWithResult: (didPop, _) {
        if (didPop) return;
        ref.read(navigationControllerProvider.notifier).setTab(HomeTabs.home);
      },
      child: Scaffold(
        body: IndexedStack(
          index: stackTabs.indexOf(selected).clamp(0, stackTabs.length - 1),
          children: [
            for (final tab in stackTabs)
              _opened.contains(tab)
                  ? TickerMode(enabled: tab == selected, child: _tab(tab))
                  : const SizedBox.shrink(),
          ],
        ),
        floatingActionButton: selected == HomeTabs.bookings
            ? FloatingActionButton.extended(
                heroTag: 'book-a-service',
                onPressed: () => openBooking(context),
                icon: const Icon(Icons.add),
                label: const AppText(AppString.book),
                tooltip: 'Book a service',
              )
            : null,
        bottomNavigationBar: NavigationBar(
          selectedIndex: selected,
          onDestinationSelected: _select,
          destinations: _destinations,
        ),
      ),
    );
  }
}
