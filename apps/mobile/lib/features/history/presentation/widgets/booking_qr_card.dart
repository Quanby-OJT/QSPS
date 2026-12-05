import 'package:flutter/material.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/history/data/history_labels.dart';
import 'package:mobile/shared/widgets/app_card.dart';
import 'package:qr_flutter/qr_flutter.dart';
import 'package:mobile/core/theme/app_colors.dart';
import 'package:mobile/shared/widgets/app_motion.dart';
import 'package:mobile/shared/layout/app_layout.dart';

/// The booking's Reference Number as a QR code, to show at the Bureau.
///
/// The code is drawn on the phone from the Reference Number, so it appears with
/// no connection. A booking that has ended has no use for it, so the code is
/// replaced by a line that says why.
class BookingQrCard extends StatelessWidget {
  const BookingQrCard({
    super.key,
    required this.referenceNumber,
    required this.status,
  });

  final String referenceNumber;

  /// The booking's exact status.
  final String status;

  static const Set<String> _endedStatuses = {
    'cancelled',
    'rejected',
    'forfeited',
    'refunded',
  };

  /// Whether the QR code is shown for a booking in [status].
  static bool showsQr(String status) => !_endedStatuses.contains(status);

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return AppCard(
      padding: const EdgeInsets.all(AppSpacing.s16),
      child: Column(
        children: [
          if (showsQr(status)) ...[
            Semantics(
              image: true,
              label: 'QR code for Reference Number $referenceNumber',
              child: AppHero(
                tag: AppHeroTags.bookingQr(referenceNumber),
                child: Container(
                  padding: const EdgeInsets.all(AppSpacing.s12),
                  decoration: BoxDecoration(
                    color: AppColors.of(context).qrBackground,
                    borderRadius: AppRadii.mediumRadius,
                  ),
                  child: QrImageView(
                    key: ValueKey('qr:$referenceNumber'),
                    data: referenceNumber,
                    version: QrVersions.auto,
                    size: 200,
                    backgroundColor: AppColors.of(context).qrBackground,
                    errorStateBuilder: (context, error) => const SizedBox(
                      width: 200,
                      height: 200,
                      child: Center(
                        child: Text(
                          'The QR code could not be drawn. Show the Reference '
                          'Number instead.',
                          textAlign: TextAlign.center,
                        ),
                      ),
                    ),
                  ),
                ),
              ),
            ),
            const SizedBox(height: AppSpacing.s12),
            Text(
              'Show this QR code at the Bureau of Quarantine.',
              textAlign: TextAlign.center,
              style: theme.textTheme.bodySmall?.copyWith(
                color: theme.colorScheme.onSurfaceVariant,
              ),
            ),
          ] else
            Text(
              'This booking is ${bookingStatusLabel(status).toLowerCase()}, '
              'so its QR code is no longer used.',
              textAlign: TextAlign.center,
              style: theme.textTheme.bodyMedium,
            ),
          const SizedBox(height: AppSpacing.s16),
          Text(
            'Reference Number',
            style: theme.textTheme.bodySmall?.copyWith(
              color: theme.colorScheme.onSurfaceVariant,
            ),
          ),
          MinTapHeight(
            child: SelectableText(
              referenceNumber,
              textAlign: TextAlign.center,
              style: theme.textTheme.titleLarge?.copyWith(
                fontWeight: FontWeight.w700,
                letterSpacing: 0.5,
              ),
            ),
          ),
        ],
      ),
    );
  }
}
