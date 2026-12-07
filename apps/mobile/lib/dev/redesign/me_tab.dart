import 'package:flutter/material.dart';

import 'harbor.dart';
import 'nav_shell.dart';

/// Me: profile, appearance, notifications, support and account. Labels follow the real settings.
class MeTab extends StatefulWidget {
  const MeTab({super.key});

  @override
  State<MeTab> createState() => _MeTabState();
}

class _MeTabState extends State<MeTab> {
  bool _push = true;
  bool _reminders = true;

  static String _modeLabel(ThemeMode m) => switch (m) { ThemeMode.system => 'System', ThemeMode.light => 'Light', ThemeMode.dark => 'Dark' };

  @override
  Widget build(BuildContext context) {
    final h = Harbor.of(context);
    return SafeArea(
      bottom: false,
      child: ListView(
        padding: EdgeInsets.fromLTRB(16, 16, 16, navClearance(context)),
        children: [
          Row(children: [
            CircleAvatar(radius: 28, backgroundColor: h.sunken, child: Text('JD', style: HText.h2(context))),
            const SizedBox(width: 16),
            Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text('Juan dela Cruz', style: HText.h2(context)),
              Text('juan.delacruz@example.ph', style: HText.small(context)),
            ])),
          ]),
          const SizedBox(height: 24),
          HGroup(children: [
            HRow(leading: Icons.person_outline, title: 'Your Profile', subtitle: 'Name, mobile number, birth date', onTap: () => showHarborSheet<void>(context, (c) => const _ProfileSheet())),
          ]),
          const SizedBox(height: 24),
          ValueListenableBuilder<ThemeMode>(
            valueListenable: harborMode,
            builder: (context, mode, _) => HGroup(title: 'Appearance', children: [
              HRow(
                leading: Icons.brightness_6_outlined,
                title: 'Theme Settings',
                trailing: Row(mainAxisSize: MainAxisSize.min, children: [Text(_modeLabel(mode), style: HText.small(context)), Icon(Icons.chevron_right, size: 20, color: h.text3)]),
                onTap: () => showHarborSheet<void>(context, (c) => const _ThemeSheet()),
              ),
            ]),
          ),
          const SizedBox(height: 24),
          HGroup(title: 'Notifications', children: [
            _SwitchRow(title: 'Push notifications', subtitle: 'Payment and booking updates', value: _push, onChanged: (v) => setState(() => _push = v)),
            _SwitchRow(title: 'Reminders', subtitle: 'The day before your slot', value: _reminders, onChanged: (v) => setState(() => _reminders = v)),
          ]),
          const SizedBox(height: 24),
          HGroup(title: 'Support', children: [
            HRow(leading: Icons.help_outline, title: 'Help and contact', subtitle: 'Phone, email and service hours', onTap: () => showHarborSheet<void>(context, (c) => const HelpSheet())),
          ]),
          const SizedBox(height: 24),
          HGroup(title: 'Account', children: [
            HRow(leading: Icons.delete_outline, title: 'Delete account', subtitle: 'Remove your personal details', destructive: true, onTap: () => showHarborSheet<void>(context, (c) => const _DeleteSheet())),
            HRow(leading: Icons.logout, title: 'Sign Out', onTap: () => showHarborSheet<void>(context, (c) => const _SignOutSheet())),
          ]),
          const SizedBox(height: 24),
          Center(child: Text('Version 1.0.0 (1)', style: HText.num(context, size: 12, color: h.text3))),
        ],
      ),
    );
  }
}

class _SwitchRow extends StatelessWidget {
  const _SwitchRow({required this.title, required this.subtitle, required this.value, required this.onChanged});
  final String title, subtitle;
  final bool value;
  final ValueChanged<bool> onChanged;

  @override
  Widget build(BuildContext context) {
    final h = Harbor.of(context);
    return MergeSemantics(
      child: InkWell(
        onTap: () => onChanged(!value),
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 64),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
            child: Row(children: [
              Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(title, style: HText.body(context)), Text(subtitle, style: HText.small(context))])),
              Switch(value: value, onChanged: onChanged, activeTrackColor: h.action, activeThumbColor: Colors.white),
            ]),
          ),
        ),
      ),
    );
  }
}

class _ThemeSheet extends StatelessWidget {
  const _ThemeSheet();

  @override
  Widget build(BuildContext context) {
    final h = Harbor.of(context);
    return ValueListenableBuilder<ThemeMode>(
      valueListenable: harborMode,
      builder: (context, mode, _) => Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text('Theme Settings', style: HText.h2(context)),
        const SizedBox(height: 16),
        HGroup(children: [
          for (final (m, title, sub) in const [(ThemeMode.system, 'System', 'Follow device theme'), (ThemeMode.light, 'Light', ''), (ThemeMode.dark, 'Dark', '')])
            HRow(
              title: title,
              subtitle: sub.isEmpty ? null : sub,
              trailing: Icon(mode == m ? Icons.check_circle : Icons.circle_outlined, color: mode == m ? h.link : h.lineStrong),
              onTap: () => harborMode.value = m,
            ),
        ]),
      ]),
    );
  }
}

class _ProfileSheet extends StatelessWidget {
  const _ProfileSheet();

  @override
  Widget build(BuildContext context) => Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
    Text('Your Profile', style: HText.h2(context)),
    const SizedBox(height: 16),
    const HField(label: 'Name', initial: 'Juan dela Cruz'),
    const SizedBox(height: 16),
    const HField(label: 'Mobile number', initial: '0917 000 0000', keyboard: TextInputType.phone),
    const SizedBox(height: 16),
    HButton('Save changes', onPressed: () => Navigator.pop(context)),
  ]);
}

class HelpSheet extends StatelessWidget {
  const HelpSheet({super.key});

  @override
  Widget build(BuildContext context) => Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
    Text('Help and contact', style: HText.h2(context)),
    const SizedBox(height: 16),
    HGroup(children: [
      const HRow(leading: Icons.call_outlined, title: 'Phone', subtitle: '(02) 8000 0000 (sample)'),
      const HRow(leading: Icons.mail_outline, title: 'Email', subtitle: 'help@example.invalid (sample)'),
      HRow(leading: Icons.schedule, title: 'Service hours', subtitle: 'Mon to Fri, 8:00 am to 4:00 pm', trailing: const SizedBox.shrink()),
    ]),
  ]);
}

class _DeleteSheet extends StatelessWidget {
  const _DeleteSheet();

  @override
  Widget build(BuildContext context) => Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
    Text('Delete account', style: HText.h2(context)),
    const SizedBox(height: 4),
    Text('This removes your personal details. Bookings and receipts that BOQ must keep stay on record without your name.', style: HText.desc(context).copyWith(fontSize: 14)),
    const SizedBox(height: 16),
    HButton('Cancel', kind: HButtonKind.outline, onPressed: () => Navigator.pop(context)),
    const SizedBox(height: 8),
    HButton('Continue to delete account', kind: HButtonKind.quiet, onPressed: () => Navigator.pop(context)),
  ]);
}

class _SignOutSheet extends StatelessWidget {
  const _SignOutSheet();

  @override
  Widget build(BuildContext context) => Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
    Text('Sign Out', style: HText.h2(context)),
    const SizedBox(height: 4),
    Text('Are you sure you want to sign out?', style: HText.desc(context).copyWith(fontSize: 14)),
    const SizedBox(height: 16),
    HButton('Sign Out', onPressed: () => Navigator.pop(context)),
    const SizedBox(height: 8),
    HButton('Cancel', kind: HButtonKind.outline, onPressed: () => Navigator.pop(context)),
  ]);
}
