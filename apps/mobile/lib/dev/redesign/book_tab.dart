import 'package:flutter/material.dart';

import 'booking_flow.dart';
import 'harbor.dart';
import 'nav_shell.dart';
import 'sample_data.dart';

/// Book: the services by group. A tap starts the booking at the Location step.
class BookTab extends StatelessWidget {
  const BookTab({super.key});

  @override
  Widget build(BuildContext context) {
    return SafeArea(
      bottom: false,
      child: ListView(
        padding: EdgeInsets.fromLTRB(16, 16, 16, navClearance(context)),
        children: [
          const ScreenTitle('Book an appointment', description: 'Choose a service. You pick the station and a time next.'),
          const SizedBox(height: 24),
          for (final (group, items) in SampleData.services) ...[
            HGroup(
              title: group,
              children: [
                for (final (name, fee) in items)
                  HRow(
                    title: name,
                    trailing: Text('PHP $fee.00', style: HText.num(context, size: 14).copyWith(color: Harbor.of(context).text2)),
                    onTap: () => Navigator.of(context).push(harborRoute(BookingFlow(initialStep: 1, service: name))),
                  ),
              ],
            ),
            const SizedBox(height: 24),
          ],
          HGroup(children: [
            HRow(
              leading: Icons.bolt_outlined,
              title: 'Expedite request',
              subtitle: 'Ask for a date with no open slots',
              onTap: () => showHarborSheet<void>(context, (c) => const ExpediteSheet()),
            ),
          ]),
        ],
      ),
    );
  }
}

class ExpediteSheet extends StatelessWidget {
  const ExpediteSheet({super.key});

  @override
  Widget build(BuildContext context) => Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
    Text('Expedite request', style: HText.h2(context)),
    const SizedBox(height: 4),
    Text('Tell us the date you need. A staff member assigns a time or replies with a reason.', style: HText.desc(context)),
    const SizedBox(height: 16),
    const HField(label: 'Date you need', initial: 'Sat, 12 Dec 2026'),
    const SizedBox(height: 16),
    HButton('Send request', onPressed: () => Navigator.pop(context)),
  ]);
}
