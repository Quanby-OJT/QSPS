import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

/// Harbor Ledger, mobile: tokens, theme and the small shared widgets.
///
/// Same system as the web prototypes: one cool neutral ramp tinted toward BOQ
/// navy, BOQ blue for actions, gold only on the seal and the endorsement stamp,
/// IBM Plex Sans (400, 500) with tabular figures, IBM Plex Mono for codes only.
/// Everything sits on a 4 px grid. Radius: controls 12, cards 16, sheets 24.
class Harbor {
  const Harbor._({
    required this.bg,
    required this.surface,
    required this.sunken,
    required this.line,
    required this.lineStrong,
    required this.text,
    required this.text2,
    required this.text3,
    required this.desc,
    required this.action,
    required this.link,
    required this.navy,
    required this.ok,
    required this.warn,
    required this.bad,
  });

  final Color bg, surface, sunken, line, lineStrong;
  final Color text, text2, text3, desc;
  final Color action, link, navy, ok, warn, bad;

  /// BOQ gold. Used only on the seal and the stamp, never as a UI colour.
  static const gold = Color(0xFFF5C542);
  static const goldInk = Color(0xFF8A6A12);

  static const light = Harbor._(
    bg: Color(0xFFF7F9FC),
    surface: Color(0xFFFFFFFF),
    sunken: Color(0xFFEFF2F7),
    line: Color(0x1C0A2540),
    lineStrong: Color(0x470A2540),
    text: Color(0xFF10243B),
    text2: Color(0xFF475A72),
    text3: Color(0xFF5B6D86),
    desc: Color(0xFF5B5F66),
    action: Color(0xFF1557B0),
    link: Color(0xFF1557B0),
    navy: Color(0xFF0A2540),
    ok: Color(0xFF2B7345),
    warn: Color(0xFF8F5F0A),
    bad: Color(0xFFB3261E),
  );

  static const dark = Harbor._(
    bg: Color(0xFF0D1522),
    surface: Color(0xFF131D2C),
    sunken: Color(0xFF1A2639),
    line: Color(0x1AFFFFFF),
    lineStrong: Color(0x47FFFFFF),
    text: Color(0xFFEEF1F5),
    text2: Color(0xFFBAC4D2),
    text3: Color(0xFF9DA9BA),
    desc: Color(0xFFBDC0C6),
    action: Color(0xFF2B62B8),
    link: Color(0xFF7BA7E8),
    navy: Color(0xFF08111E),
    ok: Color(0xFF55C487),
    warn: Color(0xFFE6A53A),
    bad: Color(0xFFF28B82),
  );

  static Harbor of(BuildContext context) =>
      Theme.of(context).brightness == Brightness.dark ? dark : light;
}

/// The prototypes' own light/dark choice. System follows the device.
final ValueNotifier<ThemeMode> harborMode = ValueNotifier(ThemeMode.system);

const _sans = 'IBMPlexSans';
const _mono = 'IBMPlexMono';
const _tnum = [FontFeature.tabularFigures()];

/// Text styles. Numbers always use [num]; [code] (mono) is only for reference codes.
class HText {
  HText._();

  static TextStyle title(BuildContext c) => TextStyle(
    fontFamily: _sans, fontSize: 28, height: 1.2, fontWeight: FontWeight.w500,
    letterSpacing: -0.3, color: Harbor.of(c).text,
  );
  static TextStyle h2(BuildContext c) => TextStyle(
    fontFamily: _sans, fontSize: 20, height: 1.3, fontWeight: FontWeight.w500,
    color: Harbor.of(c).text,
  );
  static TextStyle body(BuildContext c) => TextStyle(
    fontFamily: _sans, fontSize: 16, height: 1.5, color: Harbor.of(c).text,
  );
  static TextStyle label(BuildContext c) => TextStyle(
    fontFamily: _sans, fontSize: 14, height: 1.4, fontWeight: FontWeight.w500,
    color: Harbor.of(c).text,
  );
  static TextStyle small(BuildContext c) => TextStyle(
    fontFamily: _sans, fontSize: 14, height: 1.4, color: Harbor.of(c).text2,
  );
  static TextStyle caption(BuildContext c) => TextStyle(
    fontFamily: _sans, fontSize: 12, height: 1.4, color: Harbor.of(c).text3,
  );
  static TextStyle desc(BuildContext c) => TextStyle(
    fontFamily: _sans, fontSize: 16, height: 1.5, color: Harbor.of(c).desc,
  );

  /// Times, prices, counts: Plex Sans with tabular figures.
  static TextStyle num(BuildContext c, {double size = 16, bool medium = false, Color? color}) =>
      TextStyle(
        fontFamily: _sans, fontSize: size, height: 1.3, fontFeatures: _tnum,
        fontWeight: medium ? FontWeight.w500 : FontWeight.w400,
        color: color ?? Harbor.of(c).text,
      );

  /// Reference codes and document numbers only.
  static TextStyle code(BuildContext c, {double size = 14, Color? color}) => TextStyle(
    fontFamily: _mono, fontSize: size, height: 1.4, fontFeatures: _tnum,
    color: color ?? Harbor.of(c).text2,
  );
}

ThemeData harborTheme(Brightness brightness) {
  final h = brightness == Brightness.dark ? Harbor.dark : Harbor.light;
  final scheme = ColorScheme(
    brightness: brightness,
    primary: h.action,
    onPrimary: Colors.white,
    secondary: h.sunken,
    onSecondary: h.text,
    surface: h.surface,
    onSurface: h.text,
    error: h.bad,
    onError: Colors.white,
    outline: h.lineStrong,
    outlineVariant: h.line,
  );
  return ThemeData(
    useMaterial3: true,
    brightness: brightness,
    colorScheme: scheme,
    fontFamily: _sans,
    scaffoldBackgroundColor: h.bg,
    canvasColor: h.surface,
    dividerColor: h.line,
    splashFactory: InkRipple.splashFactory,
    appBarTheme: AppBarTheme(
      backgroundColor: h.bg,
      surfaceTintColor: Colors.transparent,
      elevation: 0,
      scrolledUnderElevation: 0,
      foregroundColor: h.text,
      titleTextStyle: TextStyle(fontFamily: _sans, fontSize: 18, fontWeight: FontWeight.w500, color: h.text),
    ),
    bottomSheetTheme: BottomSheetThemeData(
      backgroundColor: h.surface,
      surfaceTintColor: Colors.transparent,
      showDragHandle: true,
      dragHandleColor: h.lineStrong,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(24))),
    ),
    pageTransitionsTheme: const PageTransitionsTheme(builders: {
      TargetPlatform.android: CupertinoPageTransitionsBuilder(),
      TargetPlatform.iOS: CupertinoPageTransitionsBuilder(),
    }),
  );
}

/// Wraps a prototype screen in the Harbor theme and the chosen light/dark mode.
class HarborApp extends StatelessWidget {
  const HarborApp({super.key, required this.child});
  final Widget child;

  @override
  Widget build(BuildContext context) {
    return ValueListenableBuilder<ThemeMode>(
      valueListenable: harborMode,
      builder: (context, mode, _) {
        final b = switch (mode) {
          ThemeMode.light => Brightness.light,
          ThemeMode.dark => Brightness.dark,
          ThemeMode.system => MediaQuery.platformBrightnessOf(context),
        };
        return Theme(
          data: harborTheme(b),
          child: AnnotatedRegion<SystemUiOverlayStyle>(
            value: b == Brightness.dark ? SystemUiOverlayStyle.light : SystemUiOverlayStyle.dark,
            child: child,
          ),
        );
      },
    );
  }
}

/// A route that wears the Harbor theme and uses the platform's page transition.
Route<T> harborRoute<T>(Widget screen) =>
    MaterialPageRoute<T>(builder: (_) => HarborApp(child: screen));

/// Full-screen routes (the QR pass): a short fade and rise, closing faster than opening.
Route<T> harborFadeRoute<T>(Widget screen) => PageRouteBuilder<T>(
  transitionDuration: const Duration(milliseconds: 240),
  reverseTransitionDuration: const Duration(milliseconds: 180),
  pageBuilder: (_, _, _) => HarborApp(child: screen),
  transitionsBuilder: (_, a, _, child) {
    final curved = CurvedAnimation(parent: a, curve: Curves.easeOutCubic, reverseCurve: Curves.easeIn);
    return FadeTransition(
      opacity: curved,
      child: SlideTransition(
        position: Tween(begin: const Offset(0, 0.04), end: Offset.zero).animate(curved),
        child: child,
      ),
    );
  },
);

/// A bottom sheet in the Harbor look.
Future<T?> showHarborSheet<T>(BuildContext context, WidgetBuilder builder) =>
    showModalBottomSheet<T>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      builder: (c) => SafeArea(
        top: false,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(24, 0, 24, 24),
          child: builder(c),
        ),
      ),
    );

// ---------------------------------------------------------------------------
// Shared widgets
// ---------------------------------------------------------------------------

class Seal extends StatelessWidget {
  const Seal({super.key, this.height = 40});
  final double height;

  @override
  Widget build(BuildContext context) => Image.asset(
    'assets/brand/boq.png',
    height: height,
    semanticLabel: 'Bureau of Quarantine seal',
  );
}

/// A surface with a hairline. No shadow. Taps get a quiet ink ripple.
class HCard extends StatelessWidget {
  const HCard({super.key, required this.child, this.padding = const EdgeInsets.all(16), this.onTap, this.color});
  final Widget child;
  final EdgeInsets padding;
  final VoidCallback? onTap;
  final Color? color;

  @override
  Widget build(BuildContext context) {
    final h = Harbor.of(context);
    final radius = BorderRadius.circular(16);
    return Material(
      color: color ?? h.surface,
      shape: RoundedRectangleBorder(borderRadius: radius, side: BorderSide(color: h.line)),
      clipBehavior: Clip.antiAlias,
      child: InkWell(onTap: onTap, child: Padding(padding: padding, child: child)),
    );
  }
}

enum Tone { ok, warn, bad, info, idle }

/// Status as a dot and a word, never colour alone.
class StatusDot extends StatelessWidget {
  const StatusDot(this.label, this.tone, {super.key});
  final String label;
  final Tone tone;

  @override
  Widget build(BuildContext context) {
    final h = Harbor.of(context);
    final color = switch (tone) {
      Tone.ok => h.ok,
      Tone.warn => h.warn,
      Tone.bad => h.bad,
      Tone.info => h.link,
      Tone.idle => h.text3,
    };
    return Row(mainAxisSize: MainAxisSize.min, children: [
      Container(width: 8, height: 8, decoration: BoxDecoration(color: color, shape: BoxShape.circle)),
      const SizedBox(width: 8),
      Flexible(child: Text(label, style: HText.label(context).copyWith(fontSize: 13, color: color))),
    ]);
  }
}

enum HButtonKind { primary, outline, quiet }

class HButton extends StatelessWidget {
  const HButton(this.label, {super.key, this.onPressed, this.kind = HButtonKind.primary, this.icon, this.expand = true});
  final String label;
  final VoidCallback? onPressed;
  final HButtonKind kind;
  final IconData? icon;
  final bool expand;

  @override
  Widget build(BuildContext context) {
    final h = Harbor.of(context);
    final primary = kind == HButtonKind.primary;
    final fg = primary ? Colors.white : (kind == HButtonKind.quiet ? h.link : h.text);
    final child = Row(mainAxisSize: MainAxisSize.min, mainAxisAlignment: MainAxisAlignment.center, children: [
      if (icon != null) ...[Icon(icon, size: 20, color: fg), const SizedBox(width: 8)],
      Flexible(child: Text(label, textAlign: TextAlign.center, style: TextStyle(fontFamily: _sans, fontSize: 16, fontWeight: FontWeight.w500, color: fg))),
    ]);
    final shape = RoundedRectangleBorder(
      borderRadius: BorderRadius.circular(12),
      side: kind == HButtonKind.outline ? BorderSide(color: h.lineStrong) : BorderSide.none,
    );
    final btn = Material(
      color: primary ? (onPressed == null ? h.lineStrong : h.action) : Colors.transparent,
      shape: shape,
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onPressed,
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 52, minWidth: 48),
          child: Padding(padding: const EdgeInsets.symmetric(horizontal: 20), child: Center(widthFactor: expand ? null : 1, child: child)),
        ),
      ),
    );
    return Semantics(button: true, enabled: onPressed != null, label: label, excludeSemantics: true, child: expand ? SizedBox(width: double.infinity, child: btn) : btn);
  }
}

/// A visible label over a 52 px field. The error sits under it, not in a banner only.
class HField extends StatelessWidget {
  const HField({super.key, required this.label, this.initial, this.obscure = false, this.error, this.hint, this.keyboard, this.trailing, this.enabled = true});
  final String label;
  final String? initial, error, hint;
  final bool obscure, enabled;
  final TextInputType? keyboard;
  final Widget? trailing;

  @override
  Widget build(BuildContext context) {
    final h = Harbor.of(context);
    OutlineInputBorder border(Color c, [double w = 1]) => OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: BorderSide(color: c, width: w));
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
        Text(label, style: HText.label(context)),
        if (trailing != null) trailing!,
      ]),
      const SizedBox(height: 8),
      TextFormField(
        initialValue: initial,
        obscureText: obscure,
        enabled: enabled,
        keyboardType: keyboard,
        style: HText.body(context),
        decoration: InputDecoration(
          filled: true,
          fillColor: h.surface,
          isDense: false,
          contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 16),
          border: border(h.lineStrong),
          enabledBorder: border(error != null ? h.bad : h.lineStrong),
          focusedBorder: border(error != null ? h.bad : h.link, 2),
          disabledBorder: border(h.line),
        ),
      ),
      if (error != null) ...[
        const SizedBox(height: 8),
        Text(error!, style: HText.small(context).copyWith(color: h.bad)),
      ] else if (hint != null) ...[
        const SizedBox(height: 8),
        Text(hint!, style: HText.caption(context)),
      ],
    ]);
  }
}

/// Placeholder for the real Cloudflare Turnstile widget (AUTH-3). Same size,
/// does nothing: the real WebView widget mounts here.
class TurnstileSlot extends StatelessWidget {
  const TurnstileSlot({super.key});

  @override
  Widget build(BuildContext context) {
    final h = Harbor.of(context);
    return Semantics(
      label: 'Security check, Cloudflare Turnstile goes here',
      child: SizedBox(
        width: 300,
        height: 65,
        child: CustomPaint(
          painter: _DashedRRect(h.lineStrong),
          child: Center(child: Text('Cloudflare Turnstile widget goes here', style: HText.caption(context))),
        ),
      ),
    );
  }
}

class _DashedRRect extends CustomPainter {
  _DashedRRect(this.color);
  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    final path = Path()..addRRect(RRect.fromRectAndRadius(Offset.zero & size, const Radius.circular(12)));
    final paint = Paint()..color = color..style = PaintingStyle.stroke..strokeWidth = 1;
    for (final m in path.computeMetrics()) {
      for (double d = 0; d < m.length; d += 8) {
        canvas.drawPath(m.extractPath(d, math.min(d + 4, m.length)), paint);
      }
    }
  }

  @override
  bool shouldRepaint(_DashedRRect old) => old.color != color;
}

/// A title and the muted-grey description under it. Descriptions are neutral grey, not blue.
class ScreenTitle extends StatelessWidget {
  const ScreenTitle(this.title, {super.key, this.description});
  final String title;
  final String? description;

  @override
  Widget build(BuildContext context) => Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
    Text(title, style: HText.title(context)),
    if (description != null) ...[
      const SizedBox(height: 8),
      Text(description!, style: HText.desc(context)),
    ],
  ]);
}

/// A row in a grouped list: at least 56 px tall, with a hairline between rows.
class HRow extends StatelessWidget {
  const HRow({super.key, required this.title, this.subtitle, this.leading, this.trailing, this.onTap, this.destructive = false});
  final String title;
  final String? subtitle;
  final IconData? leading;
  final Widget? trailing;
  final VoidCallback? onTap;
  final bool destructive;

  @override
  Widget build(BuildContext context) {
    final h = Harbor.of(context);
    return InkWell(
      onTap: onTap,
      child: ConstrainedBox(
        constraints: const BoxConstraints(minHeight: 56),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
          child: Row(children: [
            if (leading != null) ...[Icon(leading, size: 20, color: destructive ? h.bad : h.text2), const SizedBox(width: 16)],
            Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(title, style: HText.body(context).copyWith(color: destructive ? h.bad : h.text)),
              if (subtitle != null) Text(subtitle!, style: HText.small(context)),
            ])),
            if (trailing != null) trailing!,
            if (trailing == null && onTap != null) Icon(Icons.chevron_right, size: 20, color: h.text3),
          ]),
        ),
      ),
    );
  }
}

class HGroup extends StatelessWidget {
  const HGroup({super.key, required this.children, this.title});
  final List<Widget> children;
  final String? title;

  @override
  Widget build(BuildContext context) {
    final h = Harbor.of(context);
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      if (title != null) Padding(padding: const EdgeInsets.fromLTRB(4, 0, 4, 8), child: Text(title!, style: HText.small(context))),
      Material(
        color: h.surface,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16), side: BorderSide(color: h.line)),
        clipBehavior: Clip.antiAlias,
        child: Column(children: [
          for (var i = 0; i < children.length; i++) ...[
            if (i > 0) Divider(height: 1, thickness: 1, color: h.line, indent: 16),
            children[i],
          ],
        ]),
      ),
    ]);
  }
}

/// A thin capacity bar: filled share of a slot or an hour.
class CapacityBar extends StatelessWidget {
  const CapacityBar(this.value, {super.key, this.highlight = false});
  final double value;
  final bool highlight;

  @override
  Widget build(BuildContext context) {
    final h = Harbor.of(context);
    return ClipRRect(
      borderRadius: BorderRadius.circular(2),
      child: SizedBox(height: 4, child: Stack(children: [
        Positioned.fill(child: ColoredBox(color: h.sunken)),
        FractionallySizedBox(widthFactor: value.clamp(0, 1), child: ColoredBox(color: highlight ? h.link : h.lineStrong)),
      ])),
    );
  }
}
