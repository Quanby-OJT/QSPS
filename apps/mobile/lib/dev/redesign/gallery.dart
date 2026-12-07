import 'package:flutter/material.dart';

import 'activity_tab.dart';
import 'auth_screens.dart';
import 'booking_flow.dart';
import 'docs_tab.dart';
import 'harbor.dart';
import 'nav_shell.dart';
import 'onboarding.dart';
import 'sample_data.dart';

/// Debug-only index of the mobile redesign prototypes. Sample data, no API calls.
class RedesignGallery extends StatelessWidget {
  const RedesignGallery({super.key});

  @override
  Widget build(BuildContext context) => const HarborApp(child: _Gallery());
}

class _Gallery extends StatelessWidget {
  const _Gallery();

  @override
  Widget build(BuildContext context) {
    final h = Harbor.of(context);
    void open(Widget screen) => Navigator.of(context).push(harborRoute(screen));
    final entries = <(String, Widget)>[
      ('Onboarding', const RedesignOnboarding()),
      ('Sign in', const RedesignSignIn()),
      ('Create account', const RedesignCreateAccount()),
      ('Home', const HarborShell()),
      ('Book', const HarborShell(initialTab: 1)),
      for (var i = 0; i < 7; i++) ('Booking, step ${i + 1}', BookingFlow(initialStep: i)),
      ('My transactions', const HarborShell(initialTab: 2)),
      ('Transaction detail', TransactionDetail(sampleTxns.first)),
      ('My documents', const HarborShell(initialTab: 3)),
      ('Full-screen QR', DocPass(sampleDocs.first)),
      ('Settings', const HarborShell(initialTab: 4)),
    ];
    return Scaffold(
      appBar: AppBar(title: const Text('Harbor Ledger, mobile')),
      body: ListView(padding: const EdgeInsets.fromLTRB(16, 8, 16, 32), children: [
        Text('Sample data. Nothing here calls the API.', style: HText.desc(context).copyWith(fontSize: 14)),
        const SizedBox(height: 16),
        ValueListenableBuilder<ThemeMode>(
          valueListenable: harborMode,
          builder: (context, mode, _) => SegmentedButton<ThemeMode>(
            showSelectedIcon: false,
            style: SegmentedButton.styleFrom(minimumSize: const Size(0, 48), selectedBackgroundColor: h.sunken, selectedForegroundColor: h.text, foregroundColor: h.text2, side: BorderSide(color: h.lineStrong)),
            segments: const [
              ButtonSegment(value: ThemeMode.system, label: Text('System')),
              ButtonSegment(value: ThemeMode.light, label: Text('Light')),
              ButtonSegment(value: ThemeMode.dark, label: Text('Dark')),
            ],
            selected: {mode},
            onSelectionChanged: (s) => harborMode.value = s.first,
          ),
        ),
        const SizedBox(height: 24),
        HGroup(children: [
          for (final (title, screen) in entries) HRow(title: title, onTap: () => open(screen)),
        ]),
      ]),
    );
  }
}
