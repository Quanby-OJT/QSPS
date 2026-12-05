import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/bookings/presentation/providers/bookings_providers.dart';
import 'package:mobile/features/bookings/presentation/widgets/unpaid_booking_card.dart';
import 'package:mobile/features/history/presentation/providers/history_providers.dart';
import 'package:mobile/features/home/presentation/providers/home_providers.dart';
import 'package:mobile/features/home/presentation/widgets/home_sections.dart';
import 'package:mobile/shared/layout/app_layout.dart';
import 'package:mobile/shared/widgets/app_states.dart';
import 'package:mobile/shared/widgets/app_text.dart';

/// The Home tab: the next visit with its QR code, the booking awaiting
/// payment, shortcuts to the main tasks and the Bureau's announcement.
class DashboardTab extends ConsumerWidget {
  const DashboardTab({super.key});

  Future<void> _refresh(WidgetRef ref) async {
    ref
      ..invalidate(unpaidBookingProvider)
      ..invalidate(myBookingsProvider)
      ..invalidate(homeAnnouncementProvider);
    await Future.wait<void>([
      ref.read(unpaidBookingProvider.future).then((_) {}, onError: (_) {}),
      ref.read(myBookingsProvider.future).then((_) {}, onError: (_) {}),
      ref.read(homeAnnouncementProvider.future).then((_) {}, onError: (_) {}),
    ]);
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final user = ref.watch(currentUserProvider);
    final theme = Theme.of(context);
    final firstName = user?.name.trim().split(RegExp(r'\s+')).first ?? '';

    return Scaffold(
      appBar: AppBar(title: const AppText(AppString.home)),
      body: AppRefreshList(
        onRefresh: () => _refresh(ref),
        padding: contentPadding(context),
        children: [
          Semantics(
            header: true,
            child: Text(
              firstName.isEmpty ? 'Hello!' : 'Hello, $firstName!',
              style: theme.textTheme.headlineSmall?.copyWith(
                fontWeight: FontWeight.w700,
              ),
            ),
          ),
          const SizedBox(height: AppSpacing.s4),
          AppText(
            AppString.whatWouldYouLikeToDo,
            style: theme.textTheme.bodyLarge?.copyWith(
              color: theme.colorScheme.onSurfaceVariant,
            ),
          ),
          const SizedBox(height: AppSpacing.s16),
          // Nothing is shown when no booking awaits payment.
          const UnpaidBookingCard(),
          const HomeSectionTitle('Your next visit'),
          const NextBookingSection(),
          const HomeSectionTitle('Quick actions'),
          const QuickActionsSection(),
          const HomeSectionTitle('Announcements'),
          const AnnouncementsSection(),
          const SizedBox(height: AppSpacing.s24),
        ],
      ),
    );
  }
}
