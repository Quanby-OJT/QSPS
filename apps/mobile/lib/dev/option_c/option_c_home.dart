import 'package:flutter/material.dart';

/// Option C "Clinic Calm" colours. Light and dark; gold is a fill, never text on a light ground.
class OcColors {
  const OcColors({
    required this.bg,
    required this.surface,
    required this.sunken,
    required this.line,
    required this.text,
    required this.text2,
    required this.text3,
    required this.blue,
    required this.onBlue,
    required this.blueSoft,
    required this.navy,
    required this.onNavy,
    required this.gold,
    required this.onGold,
    required this.warnBg,
    required this.warnFg,
    required this.okBg,
    required this.okFg,
  });

  final Color bg, surface, sunken, line, text, text2, text3;
  final Color blue, onBlue, blueSoft, navy, onNavy, gold, onGold;
  final Color warnBg, warnFg, okBg, okFg;

  static const light = OcColors(
    bg: Color(0xFFFAF6EE),
    surface: Color(0xFFFFFDF8),
    sunken: Color(0xFFEFE9DD),
    line: Color(0x260D2A4F),
    text: Color(0xFF0F2744),
    text2: Color(0xFF3D536B),
    text3: Color(0xFF4F657E),
    blue: Color(0xFF2452B3),
    onBlue: Color(0xFFFFFFFF),
    blueSoft: Color(0xFFDCE6FA),
    navy: Color(0xFF0D2A4F),
    onNavy: Color(0xFFF8F4EA),
    gold: Color(0xFFF2C230),
    onGold: Color(0xFF0D2A4F),
    warnBg: Color(0xFFFBEBB8),
    warnFg: Color(0xFF5A3F05),
    okBg: Color(0xFFCDEFD6),
    okFg: Color(0xFF14502B),
  );

  static const dark = OcColors(
    bg: Color(0xFF0F1826),
    surface: Color(0xFF182335),
    sunken: Color(0xFF1F2C42),
    line: Color(0x1AFFFFFF),
    text: Color(0xFFF3EFE6),
    text2: Color(0xFFB9C4D4),
    text3: Color(0xFFA3B0C3),
    blue: Color(0xFF8CB0F5),
    onBlue: Color(0xFF0F1826),
    blueSoft: Color(0xFF263B63),
    navy: Color(0xFF0A1220),
    onNavy: Color(0xFFF3EFE6),
    gold: Color(0xFFF2C230),
    onGold: Color(0xFF0D2A4F),
    warnBg: Color(0xFF4A3A10),
    warnFg: Color(0xFFFBE7A8),
    okBg: Color(0xFF1C4A2E),
    okFg: Color(0xFFC6EFD3),
  );
}

/// Bricolage Grotesque for headings, Atkinson Hyperlegible for body and UI.
class OcText {
  static TextStyle display(Color c) => TextStyle(
        fontFamily: 'Bricolage',
        fontVariations: const [FontVariation('wght', 700)],
        fontSize: 30,
        height: 1.1,
        letterSpacing: -0.5,
        color: c,
      );
  static TextStyle heading(Color c) => TextStyle(
        fontFamily: 'Bricolage',
        fontVariations: const [FontVariation('wght', 600)],
        fontSize: 20,
        height: 1.2,
        color: c,
      );
  static TextStyle body(Color c) => TextStyle(fontFamily: 'Atkinson', fontSize: 16, height: 1.4, color: c);
  static TextStyle strong(Color c) =>
      TextStyle(fontFamily: 'Atkinson', fontWeight: FontWeight.w700, fontSize: 16, height: 1.3, color: c);
  static TextStyle small(Color c) => TextStyle(fontFamily: 'Atkinson', fontSize: 14, height: 1.35, color: c);
}

/// Debug-only prototype of the mobile home in Option C. Sample data, no API calls.
/// Run on its own: `flutter run -t lib/dev/option_c/main_option_c.dart`.
class OptionCHome extends StatefulWidget {
  const OptionCHome({super.key});

  @override
  State<OptionCHome> createState() => _OptionCHomeState();
}

class _OptionCHomeState extends State<OptionCHome> {
  bool? _dark;

  @override
  Widget build(BuildContext context) {
    final dark = _dark ?? MediaQuery.platformBrightnessOf(context) == Brightness.dark;
    final c = dark ? OcColors.dark : OcColors.light;
    return Theme(
      data: ThemeData(
        brightness: dark ? Brightness.dark : Brightness.light,
        scaffoldBackgroundColor: c.bg,
        colorScheme: ColorScheme.fromSeed(seedColor: c.blue, brightness: dark ? Brightness.dark : Brightness.light),
        useMaterial3: true,
      ),
      child: Scaffold(
        backgroundColor: c.bg,
        body: SafeArea(
          bottom: false,
          child: ListView(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 112),
            children: [
              _Header(c: c, dark: dark, onToggle: () => setState(() => _dark = !dark)),
              const SizedBox(height: 20),
              _NextAppointment(c: c),
              const SizedBox(height: 24),
              Text('What would you like to do?', style: OcText.heading(c.text)),
              const SizedBox(height: 12),
              _ActionGrid(c: c),
              const SizedBox(height: 24),
              Text('News from BOQ', style: OcText.heading(c.text)),
              const SizedBox(height: 12),
              _NewsCard(c: c),
              const SizedBox(height: 12),
              _PhotoPlaceholder(c: c, n: 5, subject: 'Mobile onboarding portrait set'),
            ],
          ),
        ),
        bottomNavigationBar: _TabBar(c: c),
      ),
    );
  }
}

class _Header extends StatelessWidget {
  const _Header({required this.c, required this.dark, required this.onToggle});

  final OcColors c;
  final bool dark;
  final VoidCallback onToggle;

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
              Text('Good morning, Juan', style: OcText.heading(c.text)),
              Text('Monday, 7 December', style: OcText.small(c.text2)),
            ],
          ),
        ),
        IconButton(
          tooltip: dark ? 'Switch to light' : 'Switch to dark',
          constraints: const BoxConstraints(minWidth: 48, minHeight: 48),
          onPressed: onToggle,
          icon: Icon(dark ? Icons.light_mode_outlined : Icons.dark_mode_outlined, color: c.text),
        ),
      ],
    );
  }
}

class _Card extends StatelessWidget {
  const _Card({required this.c, required this.child, this.padding = const EdgeInsets.all(20), this.color});

  final OcColors c;
  final Widget child;
  final EdgeInsets padding;
  final Color? color;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: padding,
      decoration: BoxDecoration(
        color: color ?? c.surface,
        borderRadius: BorderRadius.circular(28),
        border: Border.all(color: c.line),
      ),
      child: child,
    );
  }
}

class _NextAppointment extends StatelessWidget {
  const _NextAppointment({required this.c});

  final OcColors c;

  @override
  Widget build(BuildContext context) {
    return _Card(
      c: c,
      color: c.navy,
      padding: const EdgeInsets.all(22),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
            decoration: BoxDecoration(color: c.warnBg, borderRadius: BorderRadius.circular(999)),
            child: Text('Waiting for payment', style: OcText.small(c.warnFg).copyWith(fontWeight: FontWeight.w700)),
          ),
          const SizedBox(height: 14),
          Text('Yellow fever vaccination', style: OcText.display(c.onNavy).copyWith(fontSize: 26)),
          const SizedBox(height: 6),
          Text('Tue 15 Dec, 9:00 AM  |  Manila Airport (NAIA)', style: OcText.body(c.onNavy)),
          const SizedBox(height: 6),
          Text('Your slot is held for 8 more minutes.', style: OcText.small(c.onNavy)),
          const SizedBox(height: 18),
          Row(
            children: [
              Expanded(
                child: FilledButton(
                  onPressed: () {},
                  style: FilledButton.styleFrom(
                    minimumSize: const Size.fromHeight(52),
                    backgroundColor: c.gold,
                    foregroundColor: c.onGold,
                    shape: const StadiumBorder(),
                  ),
                  child: Text('Pay online', style: OcText.strong(c.onGold)),
                ),
              ),
              const SizedBox(width: 12),
              OutlinedButton(
                onPressed: () {},
                style: OutlinedButton.styleFrom(
                  minimumSize: const Size(48, 52),
                  side: BorderSide(color: c.onNavy, width: 2),
                  shape: const StadiumBorder(),
                ),
                child: Text('Reschedule', style: OcText.strong(c.onNavy)),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

class _ActionGrid extends StatelessWidget {
  const _ActionGrid({required this.c});

  final OcColors c;

  @override
  Widget build(BuildContext context) {
    final items = <(IconData, String)>[
      (Icons.event_available_outlined, 'Book an appointment'),
      (Icons.description_outlined, 'My documents'),
      (Icons.receipt_long_outlined, 'My transactions'),
      (Icons.qr_code_scanner, 'Verify a document'),
    ];
    return GridView.count(
      crossAxisCount: 2,
      shrinkWrap: true,
      physics: const NeverScrollableScrollPhysics(),
      mainAxisSpacing: 12,
      crossAxisSpacing: 12,
      childAspectRatio: 1.25,
      children: [
        for (final (icon, label) in items)
          Semantics(
            button: true,
            label: label,
            child: InkWell(
              onTap: () {},
              borderRadius: BorderRadius.circular(28),
              child: _Card(
                c: c,
                padding: const EdgeInsets.all(16),
                child: Column(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Container(
                      width: 48,
                      height: 48,
                      decoration: BoxDecoration(color: c.blueSoft, borderRadius: BorderRadius.circular(16)),
                      child: Icon(icon, color: c.blue),
                    ),
                    Text(label, style: OcText.strong(c.text)),
                  ],
                ),
              ),
            ),
          ),
      ],
    );
  }
}

class _NewsCard extends StatelessWidget {
  const _NewsCard({required this.c});

  final OcColors c;

  @override
  Widget build(BuildContext context) {
    return ClipRRect(
      borderRadius: BorderRadius.circular(28),
      child: SizedBox(
        height: 190,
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
                  colors: [c.navy.withAlpha(40), c.navy.withAlpha(235)],
                ),
              ),
            ),
            Padding(
              padding: const EdgeInsets.all(18),
              child: Column(
                mainAxisAlignment: MainAxisAlignment.end,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('Holiday schedule', style: OcText.heading(c.onNavy)),
                  const SizedBox(height: 4),
                  Text('Most stations are closed on 25 and 26 December. Book your slot early.',
                      style: OcText.small(c.onNavy)),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _PhotoPlaceholder extends StatelessWidget {
  const _PhotoPlaceholder({required this.c, required this.n, required this.subject});

  final OcColors c;
  final int n;
  final String subject;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      label: 'Placeholder for photo $n: $subject',
      child: Container(
        height: 110,
        alignment: Alignment.center,
        decoration: BoxDecoration(
          color: c.sunken,
          borderRadius: BorderRadius.circular(24),
          border: Border.all(color: c.text3, width: 1.5),
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text('[BOQ-PHOTO-$n]', style: OcText.strong(c.text2)),
            Text(subject, style: OcText.small(c.text2)),
          ],
        ),
      ),
    );
  }
}

class _TabBar extends StatelessWidget {
  const _TabBar({required this.c});

  final OcColors c;

  @override
  Widget build(BuildContext context) {
    final tabs = <(IconData, String)>[
      (Icons.home_rounded, 'Home'),
      (Icons.event_available_outlined, 'Book'),
      (Icons.receipt_long_outlined, 'Activity'),
      (Icons.description_outlined, 'Documents'),
      (Icons.person_outline, 'Me'),
    ];
    return Container(
      decoration: BoxDecoration(color: c.surface, border: Border(top: BorderSide(color: c.line))),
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
                      child: Column(
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: [
                          Container(
                            width: 56,
                            height: 32,
                            decoration: BoxDecoration(
                              color: i == 0 ? c.blueSoft : Colors.transparent,
                              borderRadius: BorderRadius.circular(16),
                            ),
                            child: Icon(tabs[i].$1, color: i == 0 ? c.blue : c.text2),
                          ),
                          const SizedBox(height: 2),
                          Text(
                            tabs[i].$2,
                            style: OcText.small(i == 0 ? c.text : c.text2).copyWith(
                              fontSize: 12,
                              fontWeight: i == 0 ? FontWeight.w700 : FontWeight.w400,
                            ),
                          ),
                        ],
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
