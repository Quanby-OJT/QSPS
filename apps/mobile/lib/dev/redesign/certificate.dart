import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:qr_flutter/qr_flutter.dart';

import 'harbor.dart';
import 'sample_data.dart';

/// Round endorsement stamp: station and date on the ring. Gold is used here and on the seal only.
class Stamp extends StatelessWidget {
  const Stamp({super.key, this.size = 96, this.animate = true});
  final double size;
  final bool animate;

  @override
  Widget build(BuildContext context) {
    final stamp = Semantics(
      label: 'Endorsement stamp, NAIA Terminal 3, 2 December 2026',
      child: SizedBox(width: size, height: size, child: CustomPaint(painter: _StampPainter())),
    );
    if (!animate || MediaQuery.disableAnimationsOf(context)) {
      return Transform.rotate(angle: -0.14, child: stamp);
    }
    return TweenAnimationBuilder<double>(
      tween: Tween(begin: 0, end: 1),
      duration: const Duration(milliseconds: 500),
      curve: Curves.easeOutCubic,
      builder: (_, t, child) => Opacity(
        opacity: t,
        child: Transform.rotate(angle: -0.14 - (1 - t) * 0.17, child: Transform.scale(scale: 1.4 - 0.4 * t, child: child)),
      ),
      child: stamp,
    );
  }
}

class _StampPainter extends CustomPainter {
  static const _ink = Color(0xFF8A6A12);
  static const _ring = Color(0xFFB8922A);

  @override
  void paint(Canvas canvas, Size size) {
    final c = size.center(Offset.zero);
    final r = size.width / 2;
    final line = Paint()..style = PaintingStyle.stroke..color = _ring;
    canvas.drawCircle(c, r - 2, line..strokeWidth = 2);
    canvas.drawCircle(c, r * 0.55, line..strokeWidth = 1);

    const text = 'NAIA TERMINAL 3 · 02 DEC 2026 · ';
    final radius = r * 0.78;
    final step = 2 * math.pi / text.length;
    for (var i = 0; i < text.length; i++) {
      final tp = TextPainter(
        text: TextSpan(text: text[i], style: TextStyle(fontFamily: 'IBMPlexSans', fontSize: r * 0.17, fontWeight: FontWeight.w500, color: _ink)),
        textDirection: TextDirection.ltr,
      )..layout();
      canvas.save();
      canvas.translate(c.dx, c.dy);
      canvas.rotate(i * step - math.pi / 2);
      canvas.translate(0, -radius);
      tp.paint(canvas, Offset(-tp.width / 2, -tp.height / 2));
      canvas.restore();
    }

    final issued = TextPainter(
      text: TextSpan(text: 'ISSUED', style: TextStyle(fontFamily: 'IBMPlexSans', fontSize: r * 0.2, fontWeight: FontWeight.w500, color: _ink)),
      textDirection: TextDirection.ltr,
    )..layout();
    issued.paint(canvas, c - Offset(issued.width / 2, issued.height / 2));
  }

  @override
  bool shouldRepaint(_StampPainter old) => false;
}

/// Security-paper hatch: thin diagonal lines at 4% navy. No gradient.
class _HatchPainter extends CustomPainter {
  @override
  void paint(Canvas canvas, Size size) {
    final p = Paint()..color = const Color(0x0A0A2540)..strokeWidth = 1;
    for (double x = -size.height; x < size.width; x += 8) {
      canvas.drawLine(Offset(x, size.height), Offset(x + size.height, 0), p);
    }
  }

  @override
  bool shouldRepaint(_HatchPainter old) => false;
}

/// A printed object: it stays light in dark mode, like a real certificate would.
class Paper extends StatelessWidget {
  const Paper({super.key, required this.child, this.padding = const EdgeInsets.all(20)});
  final Widget child;
  final EdgeInsets padding;

  static const ink = Color(0xFF10243B);
  static const sheet = Color(0xFFFCFAF2);

  @override
  Widget build(BuildContext context) => DecoratedBox(
    decoration: BoxDecoration(
      color: sheet,
      borderRadius: BorderRadius.circular(16),
      border: Border.all(color: const Color(0x380A2540)),
      boxShadow: const [BoxShadow(color: Color(0x1A0A2540), blurRadius: 24, offset: Offset(0, 8))],
    ),
    child: ClipRRect(
      borderRadius: BorderRadius.circular(16),
      child: CustomPaint(painter: _HatchPainter(), child: Padding(padding: padding, child: DefaultTextStyle.merge(style: const TextStyle(color: ink), child: child))),
    ),
  );
}

/// The sample QR: real and scannable, it only encodes [SampleData.verifyUrl].
class SampleQr extends StatelessWidget {
  const SampleQr({super.key, this.size = 96});
  final double size;

  @override
  Widget build(BuildContext context) => Semantics(
    label: 'QR code for the sample verification page',
    child: Container(
      color: Colors.white,
      padding: const EdgeInsets.all(4),
      child: QrImageView(
        data: SampleData.verifyUrl,
        size: size,
        padding: EdgeInsets.zero,
        backgroundColor: Colors.white,
        eyeStyle: const QrEyeStyle(eyeShape: QrEyeShape.square, color: Color(0xFF0A2540)),
        dataModuleStyle: const QrDataModuleStyle(dataModuleShape: QrDataModuleShape.square, color: Color(0xFF0A2540)),
      ),
    ),
  );
}

class SampleMark extends StatelessWidget {
  const SampleMark({super.key});

  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
    decoration: BoxDecoration(border: Border.all(color: Paper.ink)),
    child: const Text('SAMPLE', style: TextStyle(fontFamily: 'IBMPlexSans', fontSize: 12, fontWeight: FontWeight.w500, color: Paper.ink)),
  );
}

/// International Certificate of Vaccination, clearly marked SAMPLE.
class Certificate extends StatelessWidget {
  const Certificate({super.key, this.compact = false});

  /// Compact drops the footnote and shrinks the QR, for onboarding and the home peek.
  final bool compact;

  @override
  Widget build(BuildContext context) {
    final label = TextStyle(fontFamily: 'IBMPlexSans', fontSize: 14, color: Paper.ink.withValues(alpha: 0.7));
    final value = HText.body(context).copyWith(fontSize: 14, color: Paper.ink);
    Widget row(String k, String v, {TextStyle? style}) => Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        SizedBox(width: 88, child: Text(k, style: label)),
        Expanded(child: Text(v, style: style ?? value)),
      ]),
    );

    return Paper(
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          const Seal(height: 40),
          const SizedBox(width: 12),
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text('Bureau of Quarantine', style: value.copyWith(fontWeight: FontWeight.w500, fontSize: 14)),
            Text('International Certificate of Vaccination', style: label.copyWith(fontSize: 12)),
          ])),
          const SizedBox(width: 8),
          const SampleMark(),
        ]),
        const SizedBox(height: 20),
        row('Name', SampleData.holder, style: value.copyWith(fontWeight: FontWeight.w500)),
        row('Vaccine', 'Yellow fever'),
        row('Given', '02 Dec 2026', style: HText.num(context, size: 14, color: Paper.ink)),
        row('Station', 'NAIA Terminal 3'),
        row('Document', SampleData.documentNumber, style: HText.code(context, color: Paper.ink)),
        const SizedBox(height: 12),
        Row(crossAxisAlignment: CrossAxisAlignment.end, mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
          Stamp(size: compact ? 72 : 88),
          SampleQr(size: compact ? 72 : 88),
        ]),
        if (!compact) ...[
          const SizedBox(height: 12),
          Text('Sample document for design review. Not valid for travel.', style: label.copyWith(fontSize: 12)),
        ],
      ]),
    );
  }
}
