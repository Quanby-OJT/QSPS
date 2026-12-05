import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/features/support/presentation/providers/support_contacts_provider.dart';
import 'package:mobile/shared/widgets/app_toast.dart';
import 'package:url_launcher/url_launcher.dart';
import 'package:mobile/shared/widgets/app_states.dart';
import 'package:mobile/core/theme/app_styles.dart';

/// Help and contact (MOB-1): how to reach the Bureau, read from the public
/// support endpoint the admins fill in (ADM-8). Open to signed-out visitors
/// too, so someone who cannot sign in can still find help.
class HelpScreen extends ConsumerWidget {
  const HelpScreen({super.key});

  Future<void> _open(BuildContext context, Uri uri) async {
    var opened = false;
    try {
      opened = await launchUrl(uri, mode: LaunchMode.externalApplication);
    } catch (_) {
      opened = false;
    }
    if (!opened && context.mounted) {
      AppToast.show(
        context,
        title: 'Could not open',
        message: 'This device has no app that can open it.',
        type: AppToastType.warning,
      );
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final lookup = ref.watch(supportContactsProvider);

    Future<void> refresh() async {
      ref.invalidate(supportContactsProvider);
      await ref.read(supportContactsProvider.future);
    }

    Widget failed() => AppRefreshList(
      onRefresh: refresh,
      children: [
        ErrorState(
          message:
              'We could not load the contact details. Check your '
              'connection and try again.',
          onRetry: () => ref.invalidate(supportContactsProvider),
        ),
      ],
    );

    return Scaffold(
      appBar: AppBar(title: const Text('Help and contact')),
      body: lookup.when(
        loading: () => AppSkeletonList(
          semanticLabel: 'Loading the contact details',
          header: const AppSkeleton(height: 16),
          itemBuilder: (_, _) => const SkeletonCard(lines: 1, showChip: false),
        ),
        // The provider turns failures into SupportLookup.failed, so this is
        // only a safety net.
        error: (_, _) => failed(),
        data: (result) {
          final contacts = result.contacts;
          if (result.failed || contacts == null) return failed();
          if (contacts.isEmpty) {
            return AppRefreshList(
              onRefresh: refresh,
              children: [
                EmptyState(
                  icon: Icons.support_agent_outlined,
                  title: 'No contact details yet',
                  message: 'No contact details have been published yet.',
                  actionLabel: 'Refresh',
                  onAction: () => ref.invalidate(supportContactsProvider),
                ),
              ],
            );
          }
          return AppRefreshList(
            onRefresh: refresh,
            padding: const EdgeInsets.all(AppSpacing.s16),
            children: [
              Text(
                'Need help with your QSPS account or an application? '
                'Reach the Bureau of Quarantine here.',
                style: Theme.of(context).textTheme.bodyLarge,
              ),
              const SizedBox(height: AppSpacing.s16),
              if (contacts.phone != null)
                _ContactTile(
                  icon: Icons.phone_outlined,
                  title: 'Phone',
                  value: contacts.phone!,
                  onTap: contacts.phoneUri == null
                      ? null
                      : () => _open(context, contacts.phoneUri!),
                ),
              if (contacts.email != null)
                _ContactTile(
                  icon: Icons.mail_outline,
                  title: 'Email',
                  value: contacts.email!,
                  onTap: () => _open(context, contacts.emailUri!),
                ),
              if (contacts.ticketUrl != null)
                _ContactTile(
                  icon: Icons.confirmation_number_outlined,
                  title: 'Send a ticket',
                  value: 'Open the support ticket page',
                  onTap: contacts.ticketUri == null
                      ? null
                      : () => _open(context, contacts.ticketUri!),
                ),
              if (contacts.hours != null)
                _ContactTile(
                  icon: Icons.schedule_outlined,
                  title: 'Service hours',
                  value: contacts.hours!,
                ),
            ],
          );
        },
      ),
    );
  }
}

class _ContactTile extends StatelessWidget {
  const _ContactTile({
    required this.icon,
    required this.title,
    required this.value,
    this.onTap,
  });

  final IconData icon;
  final String title;
  final String value;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Card(
      margin: const EdgeInsets.only(bottom: 12),
      child: ListTile(
        leading: Icon(icon, color: theme.colorScheme.primary),
        title: Text(title),
        subtitle: Text(value),
        trailing: onTap == null
            ? null
            : Icon(
                Icons.chevron_right,
                color: theme.colorScheme.onSurface.withValues(alpha: 0.3),
              ),
        onTap: onTap,
      ),
    );
  }
}
