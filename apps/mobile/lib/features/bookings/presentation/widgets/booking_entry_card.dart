import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/bookings/presentation/widgets/unpaid_booking_card.dart';
import 'package:mobile/features/expedite/expedite_routes.dart';
import 'package:mobile/shared/widgets/app_card.dart';
import 'package:mobile/shared/widgets/app_text.dart';
import 'package:mobile/features/bookings/presentation/widgets/book_launcher.dart';

/// The booking part of the Home tab: the booking awaiting payment, when there
/// is one, and "Book a service", the way into the booking wizard.
class BookingEntryCard extends StatelessWidget {
  const BookingEntryCard({super.key});

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const UnpaidBookingCard(),
        AppCard(
          onTap: () => openBooking(context),
          child: ListTile(
            contentPadding: const EdgeInsets.symmetric(
              horizontal: 20,
              vertical: 8,
            ),
            leading: Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: theme.colorScheme.primaryContainer.withValues(
                  alpha: 0.5,
                ),
                shape: BoxShape.circle,
              ),
              child: Icon(
                Icons.event_available_outlined,
                color: theme.colorScheme.primary,
              ),
            ),
            title: AppText(
              AppString.bookAService,
              style: theme.textTheme.bodyLarge?.copyWith(
                fontWeight: FontWeight.w600,
                color: theme.colorScheme.onSurface.withValues(alpha: 0.9),
              ),
            ),
            subtitle: AppText(
              AppString.chooseAServiceAPlaceAnd,
              style: theme.textTheme.bodyMedium?.copyWith(
                color: theme.colorScheme.onSurface.withValues(alpha: 0.6),
              ),
            ),
            trailing: const Icon(Icons.chevron_right),
          ),
        ),
        // A date with no open slot: ask BOQ to fit the client in.
        Align(
          alignment: Alignment.centerLeft,
          child: TextButton.icon(
            onPressed: () => context.push(ExpediteRoutes.requests),
            style: TextButton.styleFrom(
              minimumSize: const Size(0, AppSizes.minTapTarget),
            ),
            icon: const Icon(Icons.bolt_outlined, size: AppSizes.iconSmall),
            label: const AppText(AppString.noOpenSlotOnYourDate),
          ),
        ),
      ],
    );
  }
}
