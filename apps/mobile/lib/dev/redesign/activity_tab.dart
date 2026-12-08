import 'package:flutter/material.dart';

import 'docs_tab.dart';
import 'harbor.dart';
import 'home_tab.dart';
import 'nav_shell.dart';
import 'sample_data.dart';

(String, Tone) _statusOf(Txn t) => switch (t.status) {
  TxnStatus.awaitingPayment => ('Awaiting payment', Tone.warn),
  TxnStatus.booked => ('Booked and paid', Tone.info),
  TxnStatus.completed => ('Completed', Tone.ok),
};

/// Activity: my transactions, Active and Done.
class ActivityTab extends StatefulWidget {
  const ActivityTab({super.key});

  @override
  State<ActivityTab> createState() => _ActivityTabState();
}

class _ActivityTabState extends State<ActivityTab> {
  bool _active = true;

  @override
  Widget build(BuildContext context) {
    final h = Harbor.of(context);
    final list = sampleTxns.where((t) => t.active == _active).toList();
    return SafeArea(
      bottom: false,
      child: ListView(
        padding: EdgeInsets.fromLTRB(16, 16, 16, navClearance(context)),
        children: [
          const ScreenTitle('My transactions'),
          const SizedBox(height: 16),
          Container(
            height: 48,
            padding: const EdgeInsets.all(4),
            decoration: BoxDecoration(color: h.sunken, borderRadius: BorderRadius.circular(12)),
            child: Row(children: [
              for (final (label, value) in const [('Active', true), ('Done', false)])
                Expanded(
                  child: Semantics(
                    button: true,
                    selected: _active == value,
                    child: GestureDetector(
                      onTap: () => setState(() => _active = value),
                      child: AnimatedContainer(
                        duration: const Duration(milliseconds: 160),
                        curve: Curves.easeOut,
                        alignment: Alignment.center,
                        decoration: BoxDecoration(color: _active == value ? h.surface : Colors.transparent, borderRadius: BorderRadius.circular(8), border: Border.all(color: _active == value ? h.line : Colors.transparent)),
                        child: Text(label, style: HText.label(context).copyWith(color: _active == value ? h.text : h.text2)),
                      ),
                    ),
                  ),
                ),
            ]),
          ),
          const SizedBox(height: 16),
          for (final t in list) ...[
            _TxnCard(t),
            const SizedBox(height: 12),
          ],
        ],
      ),
    );
  }
}

class _TxnCard extends StatelessWidget {
  const _TxnCard(this.t);
  final Txn t;

  @override
  Widget build(BuildContext context) {
    final (label, tone) = _statusOf(t);
    return HCard(
      onTap: () => Navigator.of(context).push(harborRoute(TransactionDetail(t))),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [Expanded(child: StatusDot(label, tone)), Text('PHP ${t.fee}.00', style: HText.num(context, size: 14))]),
        const SizedBox(height: 12),
        Text(t.service, style: HText.label(context).copyWith(fontSize: 16)),
        const SizedBox(height: 4),
        Text('${t.when} · ${t.station}', style: HText.small(context)),
        const SizedBox(height: 8),
        Text(t.ref, style: HText.code(context, size: 12).copyWith(color: Harbor.of(context).text3)),
      ]),
    );
  }
}

/// One transaction: where it stands, what it cost, and what you can do next.
class TransactionDetail extends StatelessWidget {
  const TransactionDetail(this.t, {super.key});
  final Txn t;

  @override
  Widget build(BuildContext context) {
    final h = Harbor.of(context);
    final (label, tone) = _statusOf(t);
    // done, current, pending
    final stages = switch (t.status) {
      TxnStatus.awaitingPayment => [('Booked', '7 Dec, 10:12 am', 1), ('Paid', 'Pay before 11:42 am today', 0), ('Checked in', '', -1), ('Assessment', '', -1), ('Document issued', '', -1)],
      TxnStatus.booked => [('Booked', '9 Dec, 3:20 pm', 1), ('Paid', '9 Dec, 3:24 pm', 1), ('Checked in', 'Fri, 11 Dec', 0), ('Assessment', '', -1), ('Document issued', '', -1)],
      TxnStatus.completed => [('Booked', '30 Nov, 9:02 am', 1), ('Paid', '1 Dec, 8:15 am', 1), ('Checked in', '2 Dec, 9:58 am', 1), ('Assessment', '2 Dec, 10:20 am', 1), ('Document issued', '2 Dec, 11:05 am', 1)],
    };
    return Scaffold(
      appBar: AppBar(title: const Text('Transaction')),
      body: ListView(padding: const EdgeInsets.fromLTRB(16, 0, 16, 32), children: [
        StatusDot(label, tone),
        const SizedBox(height: 8),
        Text(t.service, style: HText.title(context)),
        const SizedBox(height: 4),
        Text('${t.when} · ${t.station}', style: HText.desc(context).copyWith(fontSize: 14)),
        const SizedBox(height: 8),
        Text(t.ref, style: HText.code(context)),
        const SizedBox(height: 24),
        Text('Progress', style: HText.h2(context)),
        const SizedBox(height: 12),
        HCard(
          child: Column(children: [
            for (var i = 0; i < stages.length; i++)
              _Stage(title: stages[i].$1, note: stages[i].$2, state: stages[i].$3, last: i == stages.length - 1),
          ]),
        ),
        const SizedBox(height: 24),
        Text('Fees', style: HText.h2(context)),
        const SizedBox(height: 12),
        HCard(
          child: Column(children: [
            for (final (k, v) in [('Service fee', t.fee - 100), ('Processing fee', 100)])
              Padding(padding: const EdgeInsets.symmetric(vertical: 4), child: Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [Text(k, style: HText.body(context)), Text('PHP $v.00', style: HText.num(context))])),
            Divider(color: h.line, height: 24),
            Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [Text('Total', style: HText.label(context)), Text('PHP ${t.fee}.00', style: HText.num(context, size: 24, medium: true))]),
          ]),
        ),
        const SizedBox(height: 24),
        if (t.status == TxnStatus.awaitingPayment) ...[
          HButton('Pay PHP ${t.fee}.00', onPressed: () => showHarborSheet<void>(context, (c) => PaySheet(amount: t.fee))),
          const SizedBox(height: 8),
          HButton('Reschedule', kind: HButtonKind.outline, onPressed: () {}),
          const SizedBox(height: 8),
          HButton('Cancel booking', kind: HButtonKind.quiet, onPressed: () {}),
        ] else if (t.status == TxnStatus.booked) ...[
          HButton('View e-Receipt', onPressed: () {}),
          const SizedBox(height: 8),
          HButton('Reschedule', kind: HButtonKind.outline, onPressed: () {}),
        ] else ...[
          HButton('Open document', onPressed: () => Navigator.of(context).push(harborFadeRoute(DocPass(sampleDocs.first)))),
          const SizedBox(height: 8),
          HButton('View e-Receipt', kind: HButtonKind.outline, onPressed: () {}),
        ],
      ]),
    );
  }
}

class _Stage extends StatelessWidget {
  const _Stage({required this.title, required this.note, required this.state, required this.last});
  final String title, note;

  /// 1 done, 0 current, -1 pending.
  final int state;
  final bool last;

  @override
  Widget build(BuildContext context) {
    final h = Harbor.of(context);
    final done = state == 1;
    final current = state == 0;
    return IntrinsicHeight(
      child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        SizedBox(
          width: 32,
          child: Column(children: [
            Container(
              width: 20,
              height: 20,
              margin: const EdgeInsets.only(top: 2),
              decoration: BoxDecoration(shape: BoxShape.circle, color: done ? h.link : Colors.transparent, border: Border.all(color: done || current ? h.link : h.lineStrong, width: 2)),
              child: done ? const Icon(Icons.check, size: 12, color: Colors.white) : null,
            ),
            if (!last) Expanded(child: Container(width: 2, color: done ? h.link : h.line)),
          ]),
        ),
        Expanded(
          child: Padding(
            padding: EdgeInsets.only(bottom: last ? 0 : 20),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(title, style: HText.label(context).copyWith(fontSize: 16, color: state < 0 ? h.text3 : h.text)),
              if (note.isNotEmpty) Text(note, style: HText.small(context).copyWith(color: current ? h.warn : h.text2)),
            ]),
          ),
        ),
      ]),
    );
  }
}
