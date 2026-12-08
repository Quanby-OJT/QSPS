import 'package:flutter/material.dart';

/// Option D "e-Service" colours. A dark navy hero, light sections, one blue for actions on light,
/// gold as the accent and the hero's tiles. Gold is a fill, never text on a light ground.
class EColors {
  static const bg = Color(0xFFFFFFFF);
  static const mist = Color(0xFFF2F5FA);
  static const line = Color(0x1F0B1B33);
  static const lineStrong = Color(0x800B1B33);
  static const ink = Color(0xFF0B1B33);
  static const ink2 = Color(0xFF36455E);
  static const ink3 = Color(0xFF4D5C75);
  static const navy = Color(0xFF0A1F44);
  static const navy2 = Color(0xFF12306A);
  static const onNavy = Color(0xFFF5F8FF);
  static const onNavy2 = Color(0xFFBCCADF);
  static const blue = Color(0xFF1747B8);
  static const blueSoft = Color(0xFFE4ECFB);
  static const gold = Color(0xFFF2C230);
  static const warnBg = Color(0xFFFBE9AE);
  static const warnFg = Color(0xFF5A3F05);
}

/// Plus Jakarta Sans throughout: heavy and tight for headings, regular for body.
class EText {
  static TextStyle _t(Color c, double size, double wght, {double height = 1.4, double spacing = 0}) => TextStyle(
        fontFamily: 'PlusJakarta',
        fontVariations: [FontVariation('wght', wght)],
        fontSize: size,
        height: height,
        letterSpacing: spacing,
        color: c,
      );

  static TextStyle display(Color c, {double size = 34}) => _t(c, size, 800, height: 1.05, spacing: -size * 0.03);
  static TextStyle heading(Color c, {double size = 20}) => _t(c, size, 700, height: 1.2, spacing: -size * 0.012);
  static TextStyle body(Color c, {double size = 16}) => _t(c, size, 400, height: 1.45);
  static TextStyle strong(Color c, {double size = 16}) => _t(c, size, 700, height: 1.3);
  static TextStyle small(Color c, {double size = 14}) => _t(c, size, 500, height: 1.35);
}

const _ease = Cubic(0.23, 1, 0.32, 1);

/// True when the system asks for less motion. Every animation below checks it.
bool _reduced(BuildContext context) => MediaQuery.of(context).disableAnimations;

/// Section reveal: fades and lifts a child in once, `index * 80ms` after the screen opens. Nothing when reduced.
class _Reveal extends StatefulWidget {
  const _Reveal({required this.index, required this.child});

  final int index;
  final Widget child;

  @override
  State<_Reveal> createState() => _RevealState();
}

class _RevealState extends State<_Reveal> with SingleTickerProviderStateMixin {
  late final AnimationController _c = AnimationController(vsync: this, duration: const Duration(milliseconds: 600));
  bool _started = false;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_started) return;
    _started = true;
    if (_reduced(context)) {
      _c.value = 1;
      return;
    }
    Future<void>.delayed(Duration(milliseconds: 100 + widget.index * 80), () {
      if (mounted) _c.forward();
    });
  }

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final a = CurvedAnimation(parent: _c, curve: _ease);
    return FadeTransition(
      opacity: a,
      child: SlideTransition(position: Tween(begin: const Offset(0, 0.04), end: Offset.zero).animate(a), child: widget.child),
    );
  }
}

/// Press feedback: scales to 0.97 in 140ms, like the web buttons. Skipped when motion is reduced.
class _Press extends StatefulWidget {
  const _Press({required this.child, required this.label, this.onTap});

  final Widget child;
  final String label;
  final VoidCallback? onTap;

  @override
  State<_Press> createState() => _PressState();
}

class _PressState extends State<_Press> {
  bool _down = false;

  @override
  Widget build(BuildContext context) {
    final scale = _down && !_reduced(context) ? 0.97 : 1.0;
    return Semantics(
      button: true,
      label: widget.label,
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTapDown: (_) => setState(() => _down = true),
        onTapCancel: () => setState(() => _down = false),
        onTapUp: (_) => setState(() => _down = false),
        onTap: widget.onTap ?? () {},
        child: AnimatedScale(
          scale: scale,
          duration: const Duration(milliseconds: 140),
          curve: _ease,
          child: ExcludeSemantics(child: widget.child),
        ),
      ),
    );
  }
}

/// Counts up from zero once. Shows the final number straight away when motion is reduced.
class _CountUp extends StatelessWidget {
  const _CountUp({required this.to, required this.style});

  final int to;
  final TextStyle style;

  static String _fmt(int n) => n.toString().replaceAllMapped(RegExp(r'\B(?=(\d{3})+(?!\d))'), (m) => ',');

  @override
  Widget build(BuildContext context) {
    final d = _reduced(context) ? Duration.zero : const Duration(milliseconds: 1400);
    return TweenAnimationBuilder<double>(
      tween: Tween(begin: 0, end: to.toDouble()),
      duration: d,
      curve: _ease,
      builder: (context, v, _) => Text(_fmt(v.round()), style: style),
    );
  }
}

/// Debug-only prototype of the mobile home in Option D. Sample data, no API calls.
/// Run on its own: `flutter run -t lib/dev/option_d/main_option_d.dart`.
class OptionDHome extends StatelessWidget {
  const OptionDHome({super.key});

  @override
  Widget build(BuildContext context) {
    return Theme(
      data: ThemeData(
        brightness: Brightness.light,
        scaffoldBackgroundColor: EColors.bg,
        colorScheme: ColorScheme.fromSeed(seedColor: EColors.blue),
        useMaterial3: true,
      ),
      child: Scaffold(
        backgroundColor: EColors.bg,
        body: ListView(
          padding: const EdgeInsets.only(bottom: 112),
          children: const [
            _Hero(),
            SizedBox(height: 28),
            _Reveal(index: 4, child: _Stats()),
            SizedBox(height: 28),
            _Reveal(index: 5, child: _News()),
          ],
        ),
        bottomNavigationBar: const _TabBar(),
      ),
    );
  }
}

/// Dark hero: greeting, the three top actions, and the next appointment card overlapping its edge.
class _Hero extends StatelessWidget {
  const _Hero();

  @override
  Widget build(BuildContext context) {
    final top = MediaQuery.paddingOf(context).top;
    return Stack(
      children: [
        Positioned(
          top: 0,
          left: 0,
          right: 0,
          height: top + 330,
          child: const DecoratedBox(
            decoration: BoxDecoration(
              color: EColors.navy,
              borderRadius: BorderRadius.vertical(bottom: Radius.circular(36)),
            ),
          ),
        ),
        Padding(
          padding: EdgeInsets.fromLTRB(16, top + 12, 16, 0),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const _Reveal(index: 0, child: _Header()),
              const SizedBox(height: 20),
              const _Reveal(index: 1, child: _Actions()),
              const SizedBox(height: 20),
              _Reveal(index: 2, child: Text('Your next visit', style: EText.display(EColors.onNavy, size: 30))),
              const SizedBox(height: 12),
              const _Reveal(index: 3, child: _NextAppointment()),
            ],
          ),
        ),
      ],
    );
  }
}

class _Header extends StatelessWidget {
  const _Header();

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        Image.asset('assets/brand/boq.png', height: 40, semanticLabel: 'Bureau of Quarantine seal'),
        const SizedBox(width: 12),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('Good morning, Juan', style: EText.heading(EColors.onNavy, size: 19)),
              Text('Monday, 7 December', style: EText.small(EColors.onNavy2)),
            ],
          ),
        ),
      ],
    );
  }
}

/// The top three actions, visible without scrolling.
class _Actions extends StatelessWidget {
  const _Actions();

  @override
  Widget build(BuildContext context) {
    const items = <(IconData, String)>[
      (Icons.event_available_outlined, 'Book'),
      (Icons.description_outlined, 'My documents'),
      (Icons.qr_code_scanner, 'Verify'),
    ];
    return Row(
      children: [
        for (var i = 0; i < items.length; i++) ...[
          if (i > 0) const SizedBox(width: 10),
          Expanded(
            child: _Press(
              label: items[i].$2 == 'Book' ? 'Book an appointment' : items[i].$2 == 'Verify' ? 'Verify a document' : items[i].$2,
              child: Container(
                height: 100,
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: const Color(0x14FFFFFF),
                  borderRadius: BorderRadius.circular(22),
                  border: Border.all(color: const Color(0x38FFFFFF)),
                ),
                child: Column(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Container(
                      width: 36,
                      height: 36,
                      decoration: BoxDecoration(color: EColors.gold, borderRadius: BorderRadius.circular(12)),
                      child: Icon(items[i].$1, size: 20, color: EColors.navy),
                    ),
                    Text(items[i].$2, style: EText.strong(EColors.onNavy, size: 14)),
                  ],
                ),
              ),
            ),
          ),
        ],
      ],
    );
  }
}

class _NextAppointment extends StatelessWidget {
  const _NextAppointment();

  @override
  Widget build(BuildContext context) {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(22),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(28),
        border: Border.all(color: EColors.line),
        boxShadow: const [BoxShadow(color: Color(0x290A1F44), blurRadius: 32, offset: Offset(0, 14))],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 5),
            decoration: BoxDecoration(color: EColors.warnBg, borderRadius: BorderRadius.circular(999)),
            child: Text('Waiting for payment', style: EText.small(EColors.warnFg, size: 13).copyWith(fontWeight: FontWeight.w700)),
          ),
          const SizedBox(height: 14),
          Text('Yellow fever vaccination', style: EText.display(EColors.ink, size: 26)),
          const SizedBox(height: 8),
          Text('Tue 15 Dec, 9:00 AM  |  Manila Airport (NAIA)', style: EText.body(EColors.ink2, size: 15)),
          const SizedBox(height: 4),
          Text('Your slot is held for 8 more minutes.', style: EText.small(EColors.ink3)),
          const SizedBox(height: 18),
          Row(
            children: [
              Expanded(
                child: _Press(
                  label: 'Pay online',
                  child: Container(
                    height: 52,
                    alignment: Alignment.center,
                    decoration: BoxDecoration(color: EColors.blue, borderRadius: BorderRadius.circular(14)),
                    child: Text('Pay online', style: EText.strong(Colors.white)),
                  ),
                ),
              ),
              const SizedBox(width: 10),
              _Press(
                label: 'Reschedule',
                child: Container(
                  height: 52,
                  padding: const EdgeInsets.symmetric(horizontal: 18),
                  alignment: Alignment.center,
                  decoration: BoxDecoration(
                    borderRadius: BorderRadius.circular(14),
                    border: Border.all(color: EColors.lineStrong, width: 2),
                  ),
                  child: Text('Reschedule', style: EText.strong(EColors.ink)),
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

/// Stats row. The figures are placeholders and say so.
class _Stats extends StatelessWidget {
  const _Stats();

  @override
  Widget build(BuildContext context) {
    const stats = <(int, String)>[(148230, 'travelers served'), (36, 'stations'), (212904, 'documents online')];
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 16),
      child: Container(
        padding: const EdgeInsets.all(20),
        decoration: BoxDecoration(color: EColors.navy, borderRadius: BorderRadius.circular(28)),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text('The service in numbers', style: EText.heading(EColors.onNavy, size: 18)),
            const SizedBox(height: 16),
            for (var i = 0; i < stats.length; i++)
              Container(
                padding: const EdgeInsets.symmetric(vertical: 12),
                decoration: BoxDecoration(border: i == 0 ? null : const Border(top: BorderSide(color: Color(0x33FFFFFF)))),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.baseline,
                  textBaseline: TextBaseline.alphabetic,
                  children: [
                    SizedBox(
                      width: 140,
                      child: _CountUp(to: stats[i].$1, style: EText.display(EColors.gold, size: 32)),
                    ),
                    Expanded(child: Text(stats[i].$2, style: EText.body(EColors.onNavy, size: 15))),
                  ],
                ),
              ),
            const SizedBox(height: 4),
            Text('Sample figures, not real data.', style: EText.small(EColors.onNavy2, size: 12)),
          ],
        ),
      ),
    );
  }
}

class _News extends StatelessWidget {
  const _News();

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 16),
      child: ClipRRect(
        borderRadius: BorderRadius.circular(28),
        child: SizedBox(
          height: 200,
          child: Stack(
            fit: StackFit.expand,
            children: [
              Image.asset(
                'assets/brand/hero-vaccination.jpg',
                fit: BoxFit.cover,
                alignment: const Alignment(0.4, 0),
                semanticLabel: 'A health worker in gloves giving an injection',
              ),
              DecoratedBox(
                decoration: BoxDecoration(
                  gradient: LinearGradient(
                    begin: Alignment.topCenter,
                    end: Alignment.bottomCenter,
                    colors: [EColors.navy.withAlpha(60), EColors.navy.withAlpha(240)],
                  ),
                ),
              ),
              Padding(
                padding: const EdgeInsets.all(20),
                child: Column(
                  mainAxisAlignment: MainAxisAlignment.end,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('Holiday schedule', style: EText.display(EColors.onNavy, size: 26)),
                    const SizedBox(height: 4),
                    Text('Most stations are closed on 25 and 26 December. Book your slot early.', style: EText.small(EColors.onNavy)),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _TabBar extends StatelessWidget {
  const _TabBar();

  @override
  Widget build(BuildContext context) {
    const tabs = <(IconData, String)>[
      (Icons.home_rounded, 'Home'),
      (Icons.event_available_outlined, 'Book'),
      (Icons.receipt_long_outlined, 'Activity'),
      (Icons.description_outlined, 'Documents'),
      (Icons.person_outline, 'Me'),
    ];
    return Container(
      decoration: const BoxDecoration(color: Colors.white, border: Border(top: BorderSide(color: EColors.line))),
      child: SafeArea(
        top: false,
        child: SizedBox(
          height: 68,
          child: Row(
            children: [
              for (var i = 0; i < tabs.length; i++)
                Expanded(
                  child: Semantics(
                    button: true,
                    selected: i == 0,
                    label: tabs[i].$2,
                    child: InkWell(
                      onTap: () {},
                      child: ExcludeSemantics(
                        child: Column(
                          mainAxisAlignment: MainAxisAlignment.center,
                          children: [
                            Container(
                              width: 56,
                              height: 32,
                              decoration: BoxDecoration(
                                color: i == 0 ? EColors.blueSoft : Colors.transparent,
                                borderRadius: BorderRadius.circular(16),
                              ),
                              child: Icon(tabs[i].$1, color: i == 0 ? EColors.blue : EColors.ink2),
                            ),
                            const SizedBox(height: 2),
                            Text(
                              tabs[i].$2,
                              style: EText.small(i == 0 ? EColors.ink : EColors.ink2, size: 12).copyWith(
                                fontWeight: i == 0 ? FontWeight.w700 : FontWeight.w500,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}
