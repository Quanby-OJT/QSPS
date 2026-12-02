import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/navigation/app_router.dart';
import 'package:mobile/shared/widgets/app_card.dart';

/// The ways into the client's history and document checks, on the Home tab,
/// under "Book a service".
class HistoryEntryCards extends StatelessWidget {
  const HistoryEntryCards({super.key});

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        _EntryCard(
          icon: Icons.receipt_long_outlined,
          title: 'My Transactions',
          subtitle: 'Your bookings, QR codes and e-Receipts',
          onTap: () => context.push(AppRoutes.transactions),
        ),
        const SizedBox(height: 12),
        _EntryCard(
          icon: Icons.description_outlined,
          title: 'My Documents',
          subtitle: 'Certificates and permits issued to you',
          onTap: () => context.push(AppRoutes.documents),
        ),
        const SizedBox(height: 12),
        _EntryCard(
          icon: Icons.qr_code_scanner,
          title: 'Verify a document',
          subtitle: 'Scan the QR code on a BOQ document',
          onTap: () => context.push(AppRoutes.scan),
        ),
      ],
    );
  }
}

class _EntryCard extends StatelessWidget {
  const _EntryCard({
    required this.icon,
    required this.title,
    required this.subtitle,
    required this.onTap,
  });

  final IconData icon;
  final String title;
  final String subtitle;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return AppCard(
      onTap: onTap,
      child: ListTile(
        contentPadding: const EdgeInsets.symmetric(horizontal: 20, vertical: 8),
        leading: Container(
          padding: const EdgeInsets.all(12),
          decoration: BoxDecoration(
            color: theme.colorScheme.primaryContainer.withValues(alpha: 0.5),
            shape: BoxShape.circle,
          ),
          child: Icon(icon, color: theme.colorScheme.primary),
        ),
        title: Text(
          title,
          style: theme.textTheme.bodyLarge?.copyWith(
            fontWeight: FontWeight.w600,
            color: theme.colorScheme.onSurface.withValues(alpha: 0.9),
          ),
        ),
        subtitle: Text(
          subtitle,
          style: theme.textTheme.bodyMedium?.copyWith(
            color: theme.colorScheme.onSurface.withValues(alpha: 0.6),
          ),
        ),
        trailing: const Icon(Icons.chevron_right),
      ),
    );
  }
}
