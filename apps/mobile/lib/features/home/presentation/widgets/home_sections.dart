import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/widgets/offline_banner.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/core/navigation/app_router.dart';
import 'package:mobile/core/navigation/navigation_provider.dart';
import 'package:mobile/core/theme/app_colors.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/announcements/data/active_announcement.dart';
import 'package:mobile/features/bookings/data/booking_format.dart';
import 'package:mobile/features/history/presentation/providers/history_providers.dart';
import 'package:mobile/features/home/data/next_booking.dart';
import 'package:mobile/features/home/presentation/home_tabs.dart';
import 'package:mobile/features/home/presentation/providers/home_providers.dart';
import 'package:mobile/shared/layout/app_layout.dart';
import 'package:mobile/shared/utils/app_error_message.dart';
import 'package:mobile/shared/widgets/app_button.dart';
import 'package:mobile/shared/widgets/app_card.dart';
import 'package:mobile/shared/widgets/app_states.dart';
import 'package:qr_flutter/qr_flutter.dart';
import 'package:mobile/shared/widgets/app_motion.dart';
import 'package:mobile/shared/widgets/app_text.dart';
import 'package:mobile/features/bookings/presentation/widgets/book_launcher.dart';

/// A heading for one part of the Home tab, announced as a heading.
class HomeSectionTitle extends StatelessWidget {
  const HomeSectionTitle(this.title, {super.key});

  final String title;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Padding(
      padding: const EdgeInsets.only(
        top: AppSpacing.s24,
        bottom: AppSpacing.s12,
      ),
      child: Semantics(
        header: true,
        child: Text(
          title,
          style: theme.textTheme.titleMedium?.copyWith(
            fontWeight: FontWeight.w700,
          ),
        ),
      ),
    );
  }
}

/// The client's next visit: Service, date and time, place and the booking QR
/// code to show at the Bureau. Tapping it opens the booking.
class NextBookingSection extends ConsumerWidget {
  const NextBookingSection({super.key, this.now});

  /// Fixed in tests; the clock otherwise.
  final DateTime? now;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final bookings = ref.watch(myBookingsProvider);

    Widget failed(String message) => ErrorState(
      compact: true,
      message: message,
      onRetry: () => ref.invalidate(myBookingsProvider),
    );

    return bookings.when(
      loading: () => Semantics(
        label: 'Loading your next booking',
        child: const SkeletonCard(lines: 3, showChip: false),
      ),
      error: (error, _) => failed(appErrorMessage(error)),
      data: (lookup) {
        if (lookup.failed) return failed(lookup.failure!);
        final visit = nextVisit(
          lookup.data?.value ?? const [],
          now ?? DateTime.now(),
        );
        if (visit == null) return const _NoUpcomingBooking();
        return _NextVisitCard(visit: visit);
      },
    );
  }
}

class _NoUpcomingBooking extends StatelessWidget {
  const _NoUpcomingBooking();

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return AppCard(
      padding: const EdgeInsets.all(AppSpacing.s16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          AppText(
            AppString.noUpcomingVisit,
            style: theme.textTheme.titleSmall?.copyWith(
              fontWeight: FontWeight.w700,
            ),
          ),
          const SizedBox(height: AppSpacing.s4),
          AppText(
            AppString.bookAServiceAndYourNext,
            style: theme.textTheme.bodyMedium?.copyWith(
              color: theme.colorScheme.onSurfaceVariant,
            ),
          ),
          const SizedBox(height: AppSpacing.s12),
          AppButton(
            onPressed: () => openBooking(context),
            icon: Icons.event_available_outlined,
            child: const AppText(AppString.bookAService),
          ),
          const OfflineActionNote(),
        ],
      ),
    );
  }
}

class _NextVisitCard extends StatelessWidget {
  const _NextVisitCard({required this.visit});

  final NextVisit visit;

  static const double _qrSize = 120;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = AppColors.of(context);
    final booking = visit.booking;
    final item = visit.item;
    final more = booking.items.length - 1;

    final details = Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          item.serviceName,
          style: theme.textTheme.titleMedium?.copyWith(
            fontWeight: FontWeight.w700,
          ),
        ),
        const SizedBox(height: AppSpacing.s4),
        Text(
          slotDetail(item.locationName, item.startsAt, item.endsAt),
          style: theme.textTheme.bodyMedium,
        ),
        if (more > 0) ...[
          const SizedBox(height: AppSpacing.s4),
          Text(
            more == 1
                ? 'and 1 more service on this booking'
                : 'and $more more services on this booking',
            style: theme.textTheme.bodySmall?.copyWith(
              color: theme.colorScheme.onSurfaceVariant,
            ),
          ),
        ],
        const SizedBox(height: AppSpacing.s8),
        AppText(
          AppString.referenceNumber,
          style: theme.textTheme.bodySmall?.copyWith(
            color: theme.colorScheme.onSurfaceVariant,
          ),
        ),
        Text(
          booking.referenceNumber,
          style: theme.textTheme.titleSmall?.copyWith(
            fontWeight: FontWeight.w700,
            letterSpacing: 0.5,
          ),
        ),
      ],
    );

    final qr = Semantics(
      image: true,
      label: 'QR code for Reference Number ${booking.referenceNumber}',
      child: AppHero(
        tag: AppHeroTags.bookingQr(booking.referenceNumber),
        child: Container(
          padding: const EdgeInsets.all(AppSpacing.s8),
          decoration: BoxDecoration(
            color: colors.qrBackground,
            borderRadius: AppRadii.smallRadius,
          ),
          child: QrImageView(
            data: booking.referenceNumber,
            version: QrVersions.auto,
            size: _qrSize,
            backgroundColor: colors.qrBackground,
            eyeStyle: QrEyeStyle(
              eyeShape: QrEyeShape.square,
              color: colors.qrForeground,
            ),
            dataModuleStyle: QrDataModuleStyle(
              dataModuleShape: QrDataModuleShape.square,
              color: colors.qrForeground,
            ),
          ),
        ),
      ),
    );

    return AppCard(
      onTap: () => context.push(AppRoutes.transaction(booking.id)),
      padding: const EdgeInsets.all(AppSpacing.s16),
      child: LayoutBuilder(
        builder: (context, constraints) {
          // Side by side when there is room, stacked on a narrow phone or
          // with very large text.
          final sideBySide =
              constraints.maxWidth >= 340 &&
              MediaQuery.textScalerOf(context).scale(1) <= 1.3;
          final hint = Padding(
            padding: const EdgeInsets.only(top: AppSpacing.s12),
            child: AppText(
              AppString.showThisQrCodeAtThe2,
              style: theme.textTheme.bodySmall?.copyWith(
                color: theme.colorScheme.onSurfaceVariant,
              ),
            ),
          );
          if (sideBySide) {
            return Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Expanded(child: details),
                    const SizedBox(width: AppSpacing.s12),
                    qr,
                  ],
                ),
                hint,
              ],
            );
          }
          return Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              details,
              const SizedBox(height: AppSpacing.s12),
              Center(child: qr),
              hint,
            ],
          );
        },
      ),
    );
  }
}

/// One shortcut on the Home tab.
class _QuickAction {
  const _QuickAction(this.icon, this.label, this.onTap);

  final IconData icon;
  final String label;
  final void Function(BuildContext context, WidgetRef ref) onTap;
}

/// Shortcuts to the main client tasks, in a grid that gains columns on wider
/// screens.
class QuickActionsSection extends ConsumerWidget {
  const QuickActionsSection({super.key});

  static final _actions = <_QuickAction>[
    _QuickAction(
      Icons.event_available_outlined,
      'Book a service',
      (context, _) => openBooking(context),
    ),
    _QuickAction(
      Icons.receipt_long_outlined,
      'My bookings',
      (_, ref) => ref
          .read(navigationControllerProvider.notifier)
          .setTab(HomeTabs.bookings),
    ),
    _QuickAction(
      Icons.qr_code_scanner,
      'Scan a QR code',
      (context, _) => context.push(AppRoutes.scan),
    ),
    _QuickAction(
      Icons.description_outlined,
      'My documents',
      (_, ref) => ref
          .read(navigationControllerProvider.notifier)
          .setTab(HomeTabs.documents),
    ),
    _QuickAction(
      Icons.pin_outlined,
      'Type a document number',
      (context, _) => context.push(AppRoutes.verifyByNumber),
    ),
    _QuickAction(
      Icons.support_agent_outlined,
      'Help and contact',
      (context, _) => context.push(AppRoutes.help),
    ),
  ];

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    return LayoutBuilder(
      builder: (context, constraints) {
        final columns = AppBreakpoints.columnsFor(constraints.maxWidth);
        const gap = AppSpacing.s12;
        final width = (constraints.maxWidth - gap * (columns - 1)) / columns;
        return Wrap(
          spacing: gap,
          runSpacing: gap,
          children: [
            for (final action in _actions)
              SizedBox(
                width: width,
                child: _QuickActionTile(
                  action: action,
                  onTap: () => action.onTap(context, ref),
                ),
              ),
          ],
        );
      },
    );
  }
}

class _QuickActionTile extends StatelessWidget {
  const _QuickActionTile({required this.action, required this.onTap});

  final _QuickAction action;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return AppCard(
      onTap: onTap,
      semanticLabel: action.label,
      child: ConstrainedBox(
        constraints: const BoxConstraints(minHeight: AppSizes.minTapTarget * 2),
        child: Padding(
          padding: const EdgeInsets.all(AppSpacing.s12),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Icon(action.icon, color: theme.colorScheme.primary),
              const SizedBox(height: AppSpacing.s8),
              Text(
                action.label,
                style: theme.textTheme.labelLarge?.copyWith(
                  fontWeight: FontWeight.w600,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// The Bureau's current announcement, when there is one.
class AnnouncementsSection extends ConsumerWidget {
  const AnnouncementsSection({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final theme = Theme.of(context);
    final announcement = ref.watch(homeAnnouncementProvider);
    return announcement.when(
      loading: () => Semantics(
        label: 'Loading announcements',
        child: const SkeletonCard(lines: 2, showChip: false),
      ),
      error: (error, _) => ErrorState(
        compact: true,
        message: 'Could not load announcements.',
        onRetry: () => ref.invalidate(homeAnnouncementProvider),
      ),
      data: (value) {
        if (value == null) {
          return AppText(
            AppString.noAnnouncementsRightNow,
            style: theme.textTheme.bodyMedium?.copyWith(
              color: theme.colorScheme.onSurfaceVariant,
            ),
          );
        }
        return _AnnouncementCard(announcement: value);
      },
    );
  }
}

class _AnnouncementCard extends StatelessWidget {
  const _AnnouncementCard({required this.announcement});

  final ActiveAnnouncement announcement;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final title = announcement.title.isEmpty
        ? 'Announcement from the Bureau'
        : announcement.title;
    return AppCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (!announcement.isVideo)
            ExcludeSemantics(
              child: AspectRatio(
                aspectRatio: 16 / 9,
                child: Image.network(
                  announcement.mediaUrl(ApiConstants.versionedUrl),
                  fit: BoxFit.cover,
                  errorBuilder: (context, error, stack) => ColoredBox(
                    color: theme.colorScheme.surfaceContainerHighest,
                    child: Icon(
                      Icons.campaign_outlined,
                      size: AppSizes.iconLarge,
                      color: theme.colorScheme.onSurfaceVariant,
                    ),
                  ),
                ),
              ),
            ),
          Padding(
            padding: const EdgeInsets.all(AppSpacing.s16),
            child: Row(
              children: [
                Icon(
                  announcement.isVideo
                      ? Icons.smart_display_outlined
                      : Icons.campaign_outlined,
                  color: theme.colorScheme.primary,
                ),
                const SizedBox(width: AppSpacing.s12),
                Expanded(
                  child: Text(
                    title,
                    style: theme.textTheme.titleSmall?.copyWith(
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
