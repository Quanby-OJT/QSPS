import 'package:awesome_snackbar_content/awesome_snackbar_content.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/features/support/presentation/providers/support_contacts_provider.dart';
import 'package:mobile/shared/utils/show_app_snack.dart';
import 'package:url_launcher/url_launcher.dart';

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
      showAppSnack(
        context,
        title: 'Could not open',
        message: 'This device has no app that can open it.',
        type: ContentType.warning,
      );
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final lookup = ref.watch(supportContactsProvider);

    return Scaffold(
      appBar: AppBar(title: const Text('Help and contact')),
      body: lookup.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        // The provider turns failures into SupportLookup.failed, so this is
        // only a safety net.
        error: (_, _) => _Message(
          icon: Icons.cloud_off_outlined,
          text: 'We could not load the contact details.',
          onRetry: () => ref.invalidate(supportContactsProvider),
        ),
        data: (result) {
          final contacts = result.contacts;
          if (result.failed || contacts == null) {
            return _Message(
              icon: Icons.cloud_off_outlined,
              text:
                  'We could not load the contact details. Check your '
                  'connection and try again.',
              onRetry: () => ref.invalidate(supportContactsProvider),
            );
          }
          if (contacts.isEmpty) {
            return _Message(
              icon: Icons.support_agent_outlined,
              text: 'No contact details have been published yet.',
              onRetry: () => ref.invalidate(supportContactsProvider),
              retryLabel: 'Refresh',
            );
          }
          return RefreshIndicator(
            onRefresh: () async {
              ref.invalidate(supportContactsProvider);
              await ref.read(supportContactsProvider.future);
            },
            child: ListView(
              physics: const AlwaysScrollableScrollPhysics(),
              padding: const EdgeInsets.all(16),
              children: [
                Text(
                  'Need help with your QSPS account or an application? '
                  'Reach the Bureau of Quarantine here.',
                  style: Theme.of(context).textTheme.bodyLarge,
                ),
                const SizedBox(height: 16),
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
            ),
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

class _Message extends StatelessWidget {
  const _Message({
    required this.icon,
    required this.text,
    required this.onRetry,
    this.retryLabel = 'Try again',
  });

  final IconData icon;
  final String text;
  final VoidCallback onRetry;
  final String retryLabel;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(icon, size: 56, color: theme.colorScheme.primary),
            const SizedBox(height: 16),
            Text(text, textAlign: TextAlign.center),
            const SizedBox(height: 16),
            OutlinedButton(onPressed: onRetry, child: Text(retryLabel)),
          ],
        ),
      ),
    );
  }
}
