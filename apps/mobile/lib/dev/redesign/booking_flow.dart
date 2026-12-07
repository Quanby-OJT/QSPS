import 'package:flutter/material.dart';

import 'book_tab.dart';
import 'certificate.dart';
import 'harbor.dart';
import 'home_tab.dart';
import 'sample_data.dart';

const _steps = ['Service', 'Location', 'Date and time', 'Your services', 'Questions', 'Review', 'Confirmation'];

/// The seven real booking steps. Static: every choice is local state, nothing is sent.
class BookingFlow extends StatefulWidget {
  const BookingFlow({super.key, this.initialStep = 0, this.service});
  final int initialStep;
  final String? service;

  @override
  State<BookingFlow> createState() => _BookingFlowState();
}

class _BookingFlowState extends State<BookingFlow> {
  late int _step = widget.initialStep;
  late String _service = widget.service ?? 'Yellow fever';
  String _station = SampleData.stations.first;
  int _dayIndex = 0;
  String _time = '9:30 am';
  String _destination = 'Brazil';
  bool _vaccinatedBefore = false;
  bool _policies = true;

  int get _fee => SampleData.services.expand((g) => g.$2).firstWhere((s) => s.$1 == _service, orElse: () => ('', 700)).$2;
  int get _total => _fee + 100;

  void _go(int s) => setState(() => _step = s.clamp(0, _steps.length - 1));

  @override
  Widget build(BuildContext context) {
    final h = Harbor.of(context);
    final last = _step == _steps.length - 1;
    return PopScope(
      canPop: _step == 0 || last,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) _go(_step - 1);
      },
      child: Scaffold(
        appBar: AppBar(
          leading: IconButton(icon: const Icon(Icons.close), tooltip: 'Close', onPressed: () => Navigator.of(context).pop()),
          title: const Text('Book an appointment'),
        ),
        body: Column(children: [
          if (!last)
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 4, 16, 16),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text.rich(TextSpan(children: [
                  TextSpan(text: 'Step ${_step + 1} of ${_steps.length}', style: HText.label(context)),
                  TextSpan(text: ' · ${_steps[_step]}', style: HText.small(context)),
                ])),
                const SizedBox(height: 8),
                ClipRRect(
                  borderRadius: BorderRadius.circular(2),
                  child: Semantics(
                    label: 'Booking progress',
                    value: 'Step ${_step + 1} of ${_steps.length}',
                    child: TweenAnimationBuilder<double>(
                      tween: Tween(end: (_step + 1) / _steps.length),
                      duration: const Duration(milliseconds: 240),
                      curve: Curves.easeOut,
                      builder: (_, v, _) => LinearProgressIndicator(value: v, minHeight: 4, backgroundColor: h.sunken, color: h.link),
                    ),
                  ),
                ),
              ]),
            ),
          Expanded(
            child: AnimatedSwitcher(
              duration: const Duration(milliseconds: 220),
              switchInCurve: Curves.easeOut,
              transitionBuilder: (child, a) => FadeTransition(
                opacity: a,
                child: SlideTransition(position: Tween(begin: const Offset(0.04, 0), end: Offset.zero).animate(a), child: child),
              ),
              child: KeyedSubtree(key: ValueKey(_step), child: _content(context)),
            ),
          ),
          if (!last) _bottomBar(context),
        ]),
      ),
    );
  }

  Widget _bottomBar(BuildContext context) {
    final h = Harbor.of(context);
    final review = _step == 5;
    return Container(
      decoration: BoxDecoration(color: h.surface, border: Border(top: BorderSide(color: h.line))),
      padding: EdgeInsets.fromLTRB(16, 12, 16, 12 + MediaQuery.paddingOf(context).bottom),
      child: Row(children: [
        if (_step > 0) ...[
          IconButton(
            onPressed: () => _go(_step - 1),
            tooltip: 'Back',
            style: IconButton.styleFrom(minimumSize: const Size(52, 52), side: BorderSide(color: h.lineStrong), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12))),
            icon: const Icon(Icons.arrow_back),
          ),
          const SizedBox(width: 12),
        ],
        if (_step >= 2) ...[
          Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
            Text('Total', style: HText.caption(context)),
            Text('PHP $_total.00', style: HText.num(context, size: 18, medium: true)),
          ]),
          const SizedBox(width: 16),
        ],
        Expanded(child: HButton(review ? 'Confirm booking' : 'Continue', onPressed: review && !_policies ? null : () => _go(_step + 1))),
      ]),
    );
  }

  Widget _content(BuildContext context) {
    return switch (_step) {
      0 => _serviceStep(context),
      1 => _locationStep(context),
      2 => _slotStep(context),
      3 => _cartStep(context),
      4 => _questionsStep(context),
      5 => _reviewStep(context),
      _ => _doneStep(context),
    };
  }

  // 1. Service
  Widget _serviceStep(BuildContext context) => ListView(padding: const EdgeInsets.fromLTRB(16, 0, 16, 24), children: [
    Text('What do you need?', style: HText.h2(context)),
    const SizedBox(height: 16),
    for (final (group, items) in SampleData.services) ...[
      HGroup(title: group, children: [
        for (final (name, fee) in items) _Choice(title: name, trailing: 'PHP $fee.00', selected: name == _service, onTap: () => setState(() => _service = name)),
      ]),
      const SizedBox(height: 16),
    ],
  ]);

  // 2. Location
  Widget _locationStep(BuildContext context) => ListView(padding: const EdgeInsets.fromLTRB(16, 0, 16, 24), children: [
    Text('Where will you go?', style: HText.h2(context)),
    const SizedBox(height: 4),
    Text('22 BOQ stations nationwide. These are a few.', style: HText.desc(context).copyWith(fontSize: 14)),
    const SizedBox(height: 16),
    const HField(label: 'Search stations'),
    const SizedBox(height: 16),
    HGroup(children: [
      for (final s in SampleData.stations) _Choice(title: s, selected: s == _station, onTap: () => setState(() => _station = s)),
    ]),
  ]);

  // 3. Date and time
  Widget _slotStep(BuildContext context) {
    final h = Harbor.of(context);
    return ListView(padding: const EdgeInsets.fromLTRB(16, 0, 16, 24), children: [
      Text('Choose a date and time', style: HText.h2(context)),
      const SizedBox(height: 4),
      Text('$_service at $_station', style: HText.desc(context).copyWith(fontSize: 14)),
      const SizedBox(height: 16),
      SizedBox(
        height: 72,
        child: ListView.separated(
          scrollDirection: Axis.horizontal,
          itemCount: SampleData.days.length,
          separatorBuilder: (_, _) => const SizedBox(width: 8),
          itemBuilder: (_, i) {
            final (dow, day) = SampleData.days[i];
            final sel = i == _dayIndex;
            return Semantics(
              button: true,
              selected: sel,
              label: '$dow $day December',
              excludeSemantics: true,
              child: InkWell(
                borderRadius: BorderRadius.circular(12),
                onTap: () => setState(() => _dayIndex = i),
                child: Container(
                  width: 56,
                  decoration: BoxDecoration(color: sel ? h.action : h.surface, borderRadius: BorderRadius.circular(12), border: Border.all(color: sel ? Colors.transparent : h.line)),
                  child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
                    Text(dow, style: HText.caption(context).copyWith(color: sel ? Colors.white : h.text3)),
                    const SizedBox(height: 4),
                    Text('$day', style: HText.num(context, size: 20, medium: true, color: sel ? Colors.white : h.text)),
                  ]),
                ),
              ),
            );
          },
        ),
      ),
      Align(alignment: Alignment.centerLeft, child: TextButton(onPressed: () => showHarborSheet<void>(context, (c) => const _CalendarSheet()), style: TextButton.styleFrom(minimumSize: const Size(48, 48)), child: Text('Choose another date', style: HText.label(context).copyWith(color: h.link)))),
      const SizedBox(height: 8),
      Text('${SampleData.days[_dayIndex].$1} ${SampleData.days[_dayIndex].$2} December', style: HText.label(context)),
      const SizedBox(height: 12),
      GridView.count(
        crossAxisCount: 2,
        shrinkWrap: true,
        physics: const NeverScrollableScrollPhysics(),
        mainAxisSpacing: 8,
        crossAxisSpacing: 8,
        childAspectRatio: 2.2,
        children: [
          for (final (time, left, cap) in SampleData.slots)
            _Slot(time: time, left: left, cap: cap, selected: time == _time, onTap: left == 0 ? null : () => setState(() => _time = time)),
        ],
      ),
      const SizedBox(height: 8),
      Row(children: [
        Text('No time that works?', style: HText.small(context)),
        TextButton(onPressed: () => showHarborSheet<void>(context, (c) => const ExpediteSheet()), style: TextButton.styleFrom(minimumSize: const Size(48, 48)), child: Text('Ask for an expedite request', style: HText.label(context).copyWith(color: h.link, fontSize: 14))),
      ]),
    ]);
  }

  // 4. Your services (cart)
  Widget _cartStep(BuildContext context) => ListView(padding: const EdgeInsets.fromLTRB(16, 0, 16, 24), children: [
    Text('Your services', style: HText.h2(context)),
    const SizedBox(height: 16),
    HCard(
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          Expanded(child: Text(_service, style: HText.label(context).copyWith(fontSize: 16))),
          Text('PHP $_fee.00', style: HText.num(context)),
        ]),
        const SizedBox(height: 4),
        Text('${SampleData.days[_dayIndex].$1} ${SampleData.days[_dayIndex].$2} Dec, $_time · $_station', style: HText.small(context)),
        const SizedBox(height: 8),
        Align(alignment: Alignment.centerLeft, child: TextButton(onPressed: () {}, style: TextButton.styleFrom(minimumSize: const Size(48, 48), padding: EdgeInsets.zero), child: Text('Remove', style: HText.label(context).copyWith(color: Harbor.of(context).bad)))),
      ]),
    ),
    const SizedBox(height: 12),
    HButton('Add another service', kind: HButtonKind.outline, icon: Icons.add, onPressed: () => showHarborSheet<void>(context, (c) => const _AddServiceSheet())),
    const SizedBox(height: 24),
    _Fees(fee: _fee),
  ]);

  // 5. Questions
  Widget _questionsStep(BuildContext context) {
    final h = Harbor.of(context);
    return ListView(padding: const EdgeInsets.fromLTRB(16, 0, 16, 24), children: [
      Text('A few questions', style: HText.h2(context)),
      const SizedBox(height: 4),
      Text('Staff use your answers to prepare your visit.', style: HText.desc(context).copyWith(fontSize: 14)),
      const SizedBox(height: 24),
      Text(SampleData.questions[0], style: HText.label(context)),
      const SizedBox(height: 8),
      SegmentedButton<bool>(
        showSelectedIcon: false,
        style: SegmentedButton.styleFrom(minimumSize: const Size(0, 48), selectedBackgroundColor: h.sunken, selectedForegroundColor: h.text, foregroundColor: h.text2, side: BorderSide(color: h.lineStrong)),
        segments: const [ButtonSegment(value: true, label: Text('Yes')), ButtonSegment(value: false, label: Text('No'))],
        selected: {_vaccinatedBefore},
        onSelectionChanged: (s) => setState(() => _vaccinatedBefore = s.first),
      ),
      const SizedBox(height: 24),
      Text(SampleData.questions[1], style: HText.label(context)),
      const SizedBox(height: 8),
      HCard(
        padding: const EdgeInsets.symmetric(horizontal: 16),
        onTap: () => showHarborSheet<void>(context, (c) => _PickSheet(title: 'Destination', options: SampleData.destinations, value: _destination, onPick: (v) => setState(() => _destination = v))),
        child: SizedBox(height: 52, child: Row(children: [Expanded(child: Text(_destination, style: HText.body(context))), Icon(Icons.unfold_more, size: 20, color: h.text3)])),
      ),
      const SizedBox(height: 24),
      const HField(label: 'When do you travel?', initial: '20 Dec 2026', hint: 'Day, month and year'),
    ]);
  }

  // 6. Review
  Widget _reviewStep(BuildContext context) {
    final h = Harbor.of(context);
    return ListView(padding: const EdgeInsets.fromLTRB(16, 0, 16, 24), children: [
      Text('Review your booking', style: HText.h2(context)),
      const SizedBox(height: 16),
      HGroup(children: [
        _Line('Service', _service),
        _Line('Station', _station),
        _Line('Date', '${SampleData.days[_dayIndex].$1} ${SampleData.days[_dayIndex].$2} Dec 2026', num: true),
        _Line('Time', _time, num: true),
      ]),
      const SizedBox(height: 16),
      _Fees(fee: _fee),
      const SizedBox(height: 16),
      InkWell(
        onTap: () => setState(() => _policies = !_policies),
        borderRadius: BorderRadius.circular(12),
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 56),
          child: Row(children: [
            Checkbox(value: _policies, onChanged: (v) => setState(() => _policies = v ?? false), activeColor: h.action),
            Expanded(child: Text('I have read the booking policies.', style: HText.body(context))),
          ]),
        ),
      ),
    ]);
  }

  // 7. Confirmation
  Widget _doneStep(BuildContext context) {
    final h = Harbor.of(context);
    return ListView(padding: const EdgeInsets.fromLTRB(16, 16, 16, 24), children: [
      Center(child: Stamp(size: 112)),
      const SizedBox(height: 24),
      Center(child: Text('Booking confirmed', style: HText.title(context))),
      const SizedBox(height: 8),
      Center(child: Text('Reference number', style: HText.small(context))),
      const SizedBox(height: 4),
      Center(child: Text('QSPS-004127', style: HText.code(context, size: 20, color: h.text))),
      const SizedBox(height: 24),
      HCard(child: Column(children: [
        _Line('Service', _service, plain: true),
        _Line('Station', _station, plain: true),
        _Line('Slot', '${SampleData.days[_dayIndex].$1} ${SampleData.days[_dayIndex].$2} Dec, $_time', num: true, plain: true),
      ])),
      const SizedBox(height: 16),
      Text('Your slot is held for 2 hours. Pay before the hold ends.', style: HText.small(context), textAlign: TextAlign.center),
      const SizedBox(height: 24),
      HButton('Pay PHP $_total.00', onPressed: () => showHarborSheet<void>(context, (c) => PaySheet(amount: _total))),
      const SizedBox(height: 8),
      HButton('Back to home', kind: HButtonKind.quiet, onPressed: () => Navigator.of(context).pop()),
    ]);
  }
}

class _Choice extends StatelessWidget {
  const _Choice({required this.title, required this.selected, required this.onTap, this.trailing});
  final String title;
  final String? trailing;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final h = Harbor.of(context);
    return Semantics(
      button: true,
      selected: selected,
      child: Material(
        color: selected ? h.sunken : Colors.transparent,
        child: InkWell(
          onTap: onTap,
          child: ConstrainedBox(
            constraints: const BoxConstraints(minHeight: 56),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
              child: Row(children: [
                Expanded(child: Text(title, style: HText.body(context).copyWith(fontWeight: selected ? FontWeight.w500 : FontWeight.w400))),
                if (trailing != null) ...[Text(trailing!, style: HText.num(context, size: 14).copyWith(color: h.text2)), const SizedBox(width: 12)],
                Icon(selected ? Icons.check_circle : Icons.circle_outlined, size: 24, color: selected ? h.link : h.lineStrong),
              ]),
            ),
          ),
        ),
      ),
    );
  }
}

class _Slot extends StatelessWidget {
  const _Slot({required this.time, required this.left, required this.cap, required this.selected, required this.onTap});
  final String time;
  final int left, cap;
  final bool selected;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final h = Harbor.of(context);
    final full = left == 0;
    return Semantics(
      button: true,
      selected: selected,
      enabled: !full,
      label: '$time, ${full ? 'full' : '$left left'}',
      excludeSemantics: true,
      child: Material(
        color: selected ? h.sunken : h.surface,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12), side: BorderSide(color: selected ? h.link : h.line, width: selected ? 2 : 1)),
        child: InkWell(
          borderRadius: BorderRadius.circular(12),
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
            child: Column(mainAxisAlignment: MainAxisAlignment.center, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
                Text(time, style: HText.num(context, medium: true, color: full ? h.text3 : h.text)),
                Text(full ? 'Full' : '$left left', style: HText.caption(context)),
              ]),
              const SizedBox(height: 8),
              CapacityBar((cap - left) / cap),
            ]),
          ),
        ),
      ),
    );
  }
}

class _Line extends StatelessWidget {
  const _Line(this.k, this.v, {this.num = false, this.plain = false});
  final String k, v;
  final bool num, plain;

  @override
  Widget build(BuildContext context) {
    final row = Padding(
      padding: plain ? const EdgeInsets.symmetric(vertical: 6) : const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
      child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        SizedBox(width: 88, child: Text(k, style: HText.small(context))),
        Expanded(child: Text(v, style: num ? HText.num(context) : HText.body(context))),
      ]),
    );
    return row;
  }
}

class _Fees extends StatelessWidget {
  const _Fees({required this.fee});
  final int fee;

  @override
  Widget build(BuildContext context) {
    final h = Harbor.of(context);
    Widget line(String k, int v) => Padding(padding: const EdgeInsets.symmetric(vertical: 4), child: Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [Text(k, style: HText.body(context)), Text('PHP $v.00', style: HText.num(context))]));
    return HCard(child: Column(children: [
      line('Service fee', fee),
      line('Processing fee', 100),
      Divider(color: h.line, height: 24),
      Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [Text('Total', style: HText.label(context)), Text('PHP ${fee + 100}.00', style: HText.num(context, size: 24, medium: true))]),
    ]));
  }
}

class _CalendarSheet extends StatelessWidget {
  const _CalendarSheet();

  static const _closed = {5, 6, 12, 13, 19, 20, 25, 26};

  @override
  Widget build(BuildContext context) {
    final h = Harbor.of(context);
    // December 2026 starts on a Tuesday, so two blank cells lead the first week.
    final cells = <int?>[null, null, for (var d = 1; d <= 31; d++) d];
    return Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
      Text('December 2026', style: HText.h2(context)),
      const SizedBox(height: 12),
      Row(children: [for (final d in const ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa']) Expanded(child: Center(child: Text(d, style: HText.caption(context))))]),
      const SizedBox(height: 4),
      GridView.count(
        crossAxisCount: 7,
        shrinkWrap: true,
        physics: const NeverScrollableScrollPhysics(),
        childAspectRatio: 1,
        children: [
          for (final d in cells)
            if (d == null)
              const SizedBox.shrink()
            else
              InkWell(
                borderRadius: BorderRadius.circular(12),
                onTap: _closed.contains(d) ? null : () => Navigator.pop(context),
                child: Center(
                  child: Container(
                    width: 44,
                    height: 44,
                    alignment: Alignment.center,
                    decoration: BoxDecoration(color: d == 14 ? h.action : null, borderRadius: BorderRadius.circular(12)),
                    child: Text('$d', style: HText.num(context, color: d == 14 ? Colors.white : (_closed.contains(d) ? h.text3 : h.text)).copyWith(decoration: _closed.contains(d) ? TextDecoration.lineThrough : null)),
                  ),
                ),
              ),
        ],
      ),
    ]);
  }
}

class _AddServiceSheet extends StatelessWidget {
  const _AddServiceSheet();

  @override
  Widget build(BuildContext context) => Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
    Text('Add another service', style: HText.h2(context)),
    const SizedBox(height: 16),
    HGroup(children: [
      for (final (name, fee) in SampleData.services.expand((g) => g.$2).take(4))
        HRow(title: name, trailing: Text('PHP $fee.00', style: HText.num(context, size: 14)), onTap: () => Navigator.pop(context)),
    ]),
  ]);
}

class _PickSheet extends StatelessWidget {
  const _PickSheet({required this.title, required this.options, required this.value, required this.onPick});
  final String title, value;
  final List<String> options;
  final ValueChanged<String> onPick;

  @override
  Widget build(BuildContext context) => Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
    Text(title, style: HText.h2(context)),
    const SizedBox(height: 16),
    HGroup(children: [
      for (final o in options)
        _Choice(title: o, selected: o == value, onTap: () {
          onPick(o);
          Navigator.pop(context);
        }),
    ]),
  ]);
}
