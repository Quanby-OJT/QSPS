import 'package:flutter/material.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/bookings/data/booking_format.dart';
import 'package:mobile/features/bookings/data/booking_models.dart';

/// How a status chip is coloured: green, amber, red or grey.
enum StatusTone { good, waiting, bad, neutral }

/// The tone of a booking's exact status.
StatusTone bookingTone(String status) {
  switch (status) {
    case 'paid':
    case 'completed':
      return StatusTone.good;
    case 'pending_approval':
    case 'pending_payment':
    case 'refund_requested':
      return StatusTone.waiting;
    case 'cancelled':
    case 'rejected':
    case 'forfeited':
      return StatusTone.bad;
    default:
      return StatusTone.neutral;
  }
}

/// The tone of a document's status.
StatusTone documentTone(String status) {
  switch (status) {
    case 'valid':
      return StatusTone.good;
    case 'revoked':
    case 'expired':
      return StatusTone.bad;
    default:
      return StatusTone.neutral;
  }
}

/// "Physical Examination + 2 more", for a booking's row in a list.
String servicesSummary(List<BookingItem> items) {
  if (items.isEmpty) return 'No services listed';
  final first = items.first.serviceName;
  final others = items.length - 1;
  return others == 0 ? first : '$first + $others more';
}

/// A short coloured label such as "Paid" or "Waiting for payment".
class StatusChip extends StatelessWidget {
  const StatusChip({super.key, required this.label, required this.tone});

  final String label;
  final StatusTone tone;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final (Color background, Color foreground) = switch (tone) {
      StatusTone.good => (
        Colors.green.withValues(alpha: 0.14),
        Colors.green.shade800,
      ),
      StatusTone.waiting => (
        Colors.amber.withValues(alpha: 0.22),
        Colors.amber.shade900,
      ),
      StatusTone.bad => (
        scheme.errorContainer.withValues(alpha: 0.6),
        scheme.error,
      ),
      StatusTone.neutral => (
        scheme.surfaceContainerHigh,
        scheme.onSurfaceVariant,
      ),
    };
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(
        color: background,
        borderRadius: AppRadii.pillRadius,
      ),
      child: Text(
        label,
        style: Theme.of(context).textTheme.labelMedium?.copyWith(
          color: foreground,
          fontWeight: FontWeight.w700,
        ),
      ),
    );
  }
}

/// Said above a screen that shows the phone's saved copy because the server
/// could not be reached.
class SavedCopyNotice extends StatelessWidget {
  const SavedCopyNotice({super.key, required this.savedAt});

  final DateTime savedAt;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Semantics(
      liveRegion: true,
      child: Container(
        width: double.infinity,
        padding: const EdgeInsets.all(AppSpacing.s12),
        decoration: BoxDecoration(
          color: theme.colorScheme.surfaceContainerHigh,
          borderRadius: AppRadii.mediumRadius,
        ),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Icon(
              Icons.cloud_off_outlined,
              size: 20,
              color: theme.colorScheme.onSurfaceVariant,
            ),
            const SizedBox(width: AppSpacing.s8),
            Expanded(
              child: Text(
                'Could not reach the server. Showing your saved copy from '
                '${deadlineLabel(savedAt)}. It may be out of date.',
                style: theme.textTheme.bodySmall,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// A heading above a group of rows.
class SectionTitle extends StatelessWidget {
  const SectionTitle(this.text, {super.key});

  final String text;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(
        top: AppSpacing.s24,
        bottom: AppSpacing.s8,
      ),
      child: Text(
        text,
        style: Theme.of(
          context,
        ).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700),
      ),
    );
  }
}

/// A label on the left and its value on the right.
class DetailRow extends StatelessWidget {
  const DetailRow({
    super.key,
    required this.label,
    required this.value,
    this.bold = false,
  });

  final String label;
  final String value;
  final bool bold;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final style = bold
        ? theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700)
        : theme.textTheme.bodyMedium;
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 3),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Expanded(
            child: Text(
              label,
              style: style?.copyWith(
                color: bold ? null : theme.colorScheme.onSurfaceVariant,
              ),
            ),
          ),
          const SizedBox(width: AppSpacing.s12),
          Flexible(
            child: Text(value, style: style, textAlign: TextAlign.end),
          ),
        ],
      ),
    );
  }
}

/// A scrolling page that can always be pulled down to refresh.
class RefreshableList extends StatelessWidget {
  const RefreshableList({
    super.key,
    required this.onRefresh,
    required this.children,
  });

  final Future<void> Function() onRefresh;
  final List<Widget> children;

  @override
  Widget build(BuildContext context) {
    return RefreshIndicator(
      onRefresh: onRefresh,
      child: ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.all(AppSpacing.s24),
        children: children,
      ),
    );
  }
}
