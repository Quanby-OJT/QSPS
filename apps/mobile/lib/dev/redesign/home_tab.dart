import 'package:flutter/material.dart';

import 'book_tab.dart';
import 'certificate.dart';
import 'harbor.dart';
import 'me_tab.dart';
import 'nav_shell.dart';

/// Home: what needs doing first, then the three things people come for.
class HomeTab extends StatelessWidget {
  const HomeTab({super.key});

  @override
  Widget build(BuildContext context) {
    final h = Harbor.of(context);
    final shell = ShellScope.of(context);
    return SafeArea(
      bottom: false,
      child: ListView(
        padding: EdgeInsets.fromLTRB(16, 16, 16, navClearance(context)),
        children: [
          Row(children: [
            Expanded(child: Text('Monday, 7 December', style: HText.title(context))),
            const SizedBox(width: 12),
            CircleAvatar(radius: 20, backgroundColor: h.sunken, child: Text('JD', style: HText.label(context))),
          ]),
          const SizedBox(height: 24),
          _NextAction(onPay: () => _paySheet(context)),
          const SizedBox(height: 24),
          Text('Quick actions', style: HText.h2(context)),
          const SizedBox(height: 12),
          Row(children: [
            Expanded(child: _Action(icon: Icons.qr_code_scanner, label: 'Verify a document', onTap: () => _verifySheet(context))),
            const SizedBox(width: 12),
            Expanded(child: _Action(icon: Icons.bolt_outlined, label: 'Expedite request', onTap: () => showHarborSheet<void>(context, (c) => const ExpediteSheet()))),
            const SizedBox(width: 12),
            Expanded(child: _Action(icon: Icons.help_outline, label: 'Help', onTap: () => showHarborSheet<void>(context, (c) => const HelpSheet()))),
          ]),
          const SizedBox(height: 24),
          Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, crossAxisAlignment: CrossAxisAlignment.baseline, textBaseline: TextBaseline.alphabetic, children: [
            Text('My documents', style: HText.h2(context)),
            TextButton(onPressed: () => shell.goTo(3), style: TextButton.styleFrom(minimumSize: const Size(48, 48)), child: Text('Open', style: HText.label(context).copyWith(color: h.link))),
          ]),
          const SizedBox(height: 4),
          // Peek: the top of the certificate, cut off by the edge of the list.
          GestureDetector(
            onTap: () => shell.goTo(3),
            child: ClipRect(child: Align(alignment: Alignment.topCenter, heightFactor: 0.5, child: const Certificate(compact: true))),
          ),
          const SizedBox(height: 24),
          Text('Announcements', style: HText.h2(context)),
          const SizedBox(height: 12),
          HCard(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text('Holiday schedule', style: HText.label(context)),
              const SizedBox(height: 4),
              Text('Most stations are closed on 25 and 26 December. Book your slot early.', style: HText.small(context)),
            ]),
          ),
        ],
      ),
    );
  }

  static void _paySheet(BuildContext context) => showHarborSheet<void>(context, (c) => const PaySheet(amount: 800));

  static void _verifySheet(BuildContext context) => showHarborSheet<void>(
    context,
    (c) => Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
      Text('Verify a document', style: HText.h2(c)),
      const SizedBox(height: 4),
      Text('Scan the QR code on a certificate, or type its document number and code.', style: HText.desc(c)),
      const SizedBox(height: 16),
      HButton('Scan a QR code', icon: Icons.qr_code_scanner, onPressed: () => Navigator.pop(c)),
      const SizedBox(height: 8),
      HButton('Enter a document number', kind: HButtonKind.outline, onPressed: () => Navigator.pop(c)),
    ]),
  );
}

class _NextAction extends StatelessWidget {
  const _NextAction({required this.onPay});
  final VoidCallback onPay;

  @override
  Widget build(BuildContext context) {
    final h = Harbor.of(context);
    return HCard(
      padding: const EdgeInsets.all(20),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        const StatusDot('Awaiting payment', Tone.warn),
        const SizedBox(height: 12),
        Text('Yellow fever vaccination', style: HText.h2(context)),
        const SizedBox(height: 4),
        Text('Mon, 14 Dec, 9:30 am · NAIA Terminal 3', style: HText.small(context)),
        const SizedBox(height: 16),
        Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
          Text('1:42:09', style: HText.num(context, size: 28, medium: true)),
          const SizedBox(width: 8),
          Padding(padding: const EdgeInsets.only(bottom: 4), child: Text('left to pay', style: HText.small(context))),
        ]),
        const SizedBox(height: 16),
        HButton('Pay PHP 800.00', onPressed: onPay),
        const SizedBox(height: 4),
        Center(child: TextButton(onPressed: () {}, style: TextButton.styleFrom(minimumSize: const Size(48, 48)), child: Text('Cancel booking', style: HText.label(context).copyWith(color: h.text2)))),
      ]),
    );
  }
}

class _Action extends StatelessWidget {
  const _Action({required this.icon, required this.label, required this.onTap});
  final IconData icon;
  final String label;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final h = Harbor.of(context);
    return HCard(
      onTap: onTap,
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 16),
      child: SizedBox(
        height: 72,
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Icon(icon, size: 24, color: h.link),
          const Spacer(),
          Text(label, maxLines: 2, overflow: TextOverflow.ellipsis, style: HText.label(context).copyWith(fontSize: 13, height: 1.25)),
        ]),
      ),
    );
  }
}

/// Payment sheet: the amount, then one button. The real checkout opens in a browser.
class PaySheet extends StatelessWidget {
  const PaySheet({super.key, required this.amount});
  final int amount;

  @override
  Widget build(BuildContext context) => Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
    Text('Pay for your booking', style: HText.h2(context)),
    const SizedBox(height: 4),
    Text('Yellow fever vaccination · Mon, 14 Dec, 9:30 am', style: HText.desc(context).copyWith(fontSize: 14)),
    const SizedBox(height: 16),
    for (final (k, v) in const [('Vaccination fee', 700), ('Processing fee', 100)])
      Padding(padding: const EdgeInsets.symmetric(vertical: 4), child: Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
        Text(k, style: HText.body(context)),
        Text('PHP $v.00', style: HText.num(context)),
      ])),
    Divider(color: Harbor.of(context).line, height: 24),
    Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
      Text('Total', style: HText.label(context)),
      Text('PHP $amount.00', style: HText.num(context, size: 24, medium: true)),
    ]),
    const SizedBox(height: 16),
    HButton('Continue to payment', onPressed: () => Navigator.pop(context)),
  ]);
}
