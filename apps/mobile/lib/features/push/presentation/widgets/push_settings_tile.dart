import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/features/push/presentation/providers/push_providers.dart';
import 'package:mobile/services/notifications/notification_service.dart';
import 'package:mobile/shared/widgets/section_header.dart';
import 'package:mobile/shared/widgets/settings_group.dart';

/// The push notification switch on the Settings tab (MOB-5).
///
/// On: the phone is registered for booking, payment and document alerts. Off:
/// the phone is removed from the server, so nothing more is sent to it. Hidden
/// in a build without Firebase configuration.
class PushSettingsTile extends ConsumerStatefulWidget {
  const PushSettingsTile({super.key});

  @override
  ConsumerState<PushSettingsTile> createState() => _PushSettingsTileState();
}

class _PushSettingsTileState extends ConsumerState<PushSettingsTile> {
  bool? _on;
  bool _saving = false;

  Future<void> _change(bool value) async {
    final registration = ref.read(pushRegistrationProvider);
    final messenger = ScaffoldMessenger.of(context);
    setState(() {
      _saving = true;
      _on = value;
    });
    try {
      final allowed = await registration.setEnabled(value);
      if (value && !allowed) {
        messenger.showSnackBar(
          SnackBar(
            content: const Text(
              'Notifications are off for QSPS on this phone. '
              'Turn them on in your phone settings.',
            ),
            action: SnackBarAction(
              label: 'Settings',
              onPressed: NotificationService.instance.openSystemSettings,
            ),
          ),
        );
      }
    } catch (_) {
      if (mounted) setState(() => _on = !value);
      messenger.showSnackBar(
        const SnackBar(
          content: Text(
            'Push notifications could not be changed. Check your internet '
            'and try again.',
          ),
        ),
      );
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    if (ref.watch(pushMessagingProvider) == null) {
      return const SizedBox.shrink();
    }
    final registration = ref.watch(pushRegistrationProvider);
    final on = _on ?? registration.enabled;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const SectionHeader(title: 'Push notifications'),
        SettingsGroup(
          children: [
            Material(
              type: MaterialType.transparency,
              child: SwitchListTile(
                secondary: const Icon(Icons.notifications_active_outlined),
                title: const Text('Booking and payment alerts'),
                subtitle: const Text(
                  'A notification on this phone when your booking, payment '
                  'or document changes',
                ),
                value: on,
                onChanged: _saving ? null : _change,
              ),
            ),
          ],
        ),
        const SizedBox(height: 16),
      ],
    );
  }
}
