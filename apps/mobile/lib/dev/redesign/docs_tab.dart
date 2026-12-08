import 'package:flutter/material.dart';

import 'certificate.dart';
import 'harbor.dart';
import 'nav_shell.dart';
import 'sample_data.dart';

/// Docs: a wallet. Cards overlap in a stack, a tap opens the full-screen pass.
class DocsTab extends StatelessWidget {
  const DocsTab({super.key});

  static const _peek = 76.0;
  static const _full = 176.0;

  @override
  Widget build(BuildContext context) {
    final n = sampleDocs.length;
    final stackHeight = _peek * (n - 1) + _full;
    return SafeArea(
      bottom: false,
      child: ListView(
        padding: EdgeInsets.fromLTRB(16, 16, 16, navClearance(context)),
        children: [
          const ScreenTitle('My documents', description: 'Tap a card to show its QR code.'),
          const SizedBox(height: 24),
          SizedBox(
            height: stackHeight,
            child: Stack(children: [
              for (var i = 0; i < n; i++)
                Positioned(
                  top: i * _peek,
                  left: 0,
                  right: 0,
                  height: _full,
                  child: GestureDetector(
                    onTap: () => Navigator.of(context).push(harborFadeRoute(DocPass(sampleDocs[i]))),
                    child: _WalletCard(sampleDocs[i], isIcv: i == 0),
                  ),
                ),
            ]),
          ),
          const SizedBox(height: 24),
          HButton('Verify a document', kind: HButtonKind.outline, icon: Icons.qr_code_scanner, onPressed: () {}),
        ],
      ),
    );
  }
}

class _WalletCard extends StatelessWidget {
  const _WalletCard(this.doc, {required this.isIcv});
  final SampleDoc doc;
  final bool isIcv;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      button: true,
      label: '${doc.title}, ${doc.note}. Show QR code',
      excludeSemantics: true,
      child: Paper(
        padding: const EdgeInsets.all(16),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            const Seal(height: 32),
            const SizedBox(width: 12),
            Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(doc.title, maxLines: 2, overflow: TextOverflow.ellipsis, style: HText.label(context).copyWith(fontSize: 15, color: Paper.ink)),
              Text(doc.note, style: HText.small(context).copyWith(color: Paper.ink.withValues(alpha: 0.7))),
            ])),
            const SizedBox(width: 8),
            const SampleMark(),
          ]),
          const Spacer(),
          Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
            Expanded(child: Text(doc.number, style: HText.code(context, color: Paper.ink))),
            if (isIcv) const Stamp(size: 48, animate: false),
          ]),
        ]),
      ),
    );
  }
}

/// The full-screen pass: a large QR on white, readable at arm's length.
class DocPass extends StatelessWidget {
  const DocPass(this.doc, {super.key});
  final SampleDoc doc;

  @override
  Widget build(BuildContext context) {
    final h = Harbor.of(context);
    return Scaffold(
      appBar: AppBar(
        leading: IconButton(icon: const Icon(Icons.close), tooltip: 'Close', onPressed: () => Navigator.of(context).pop()),
        actions: const [Padding(padding: EdgeInsets.only(right: 16), child: Center(child: SampleMarkOnPage()))],
      ),
      body: SafeArea(
        child: LayoutBuilder(builder: (context, box) {
          final qr = (box.maxWidth - 64).clamp(200.0, 320.0);
          return SingleChildScrollView(
            padding: const EdgeInsets.fromLTRB(24, 0, 24, 24),
            child: ConstrainedBox(
              constraints: BoxConstraints(minHeight: box.maxHeight - 24),
              child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
                Text(doc.title, textAlign: TextAlign.center, style: HText.h2(context)),
                const SizedBox(height: 4),
                Text(doc.note, style: HText.small(context)),
                const SizedBox(height: 24),
                TweenAnimationBuilder<double>(
                  tween: Tween(begin: 0.92, end: 1),
                  duration: const Duration(milliseconds: 280),
                  curve: Curves.easeOutCubic,
                  builder: (_, s, child) => Transform.scale(scale: s, child: child),
                  child: Container(
                    padding: const EdgeInsets.all(16),
                    decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(24), border: Border.all(color: h.line)),
                    child: SampleQr(size: qr),
                  ),
                ),
                const SizedBox(height: 24),
                Text(doc.number, style: HText.code(context, size: 16, color: h.text)),
                const SizedBox(height: 8),
                Text('Show this code at the station, or share it so someone can verify it.', textAlign: TextAlign.center, style: HText.desc(context).copyWith(fontSize: 14)),
                const SizedBox(height: 4),
                Text('Sample document. Not valid for travel.', textAlign: TextAlign.center, style: HText.caption(context)),
                const SizedBox(height: 24),
                Row(children: [
                  Expanded(child: HButton('Share', kind: HButtonKind.outline, icon: Icons.ios_share, onPressed: () => showHarborSheet<void>(context, (c) => const _ShareSheet()))),
                  const SizedBox(width: 12),
                  Expanded(child: HButton('Download', icon: Icons.download, onPressed: () => showHarborSheet<void>(context, (c) => const _DownloadSheet()))),
                ]),
              ]),
            ),
          );
        }),
      ),
    );
  }
}

/// SAMPLE tag drawn with page colours (the card version is fixed to paper colours).
class SampleMarkOnPage extends StatelessWidget {
  const SampleMarkOnPage({super.key});

  @override
  Widget build(BuildContext context) {
    final h = Harbor.of(context);
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
      decoration: BoxDecoration(border: Border.all(color: h.text)),
      child: Text('SAMPLE', style: HText.label(context).copyWith(fontSize: 12)),
    );
  }
}

class _ShareSheet extends StatelessWidget {
  const _ShareSheet();

  @override
  Widget build(BuildContext context) => Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
    Text('Share verification link', style: HText.h2(context)),
    const SizedBox(height: 4),
    Text('Anyone with the link can check that BOQ issued this document.', style: HText.desc(context).copyWith(fontSize: 14)),
    const SizedBox(height: 16),
    HGroup(children: [
      HRow(leading: Icons.link, title: 'Copy link', onTap: () => Navigator.pop(context)),
      HRow(leading: Icons.mail_outline, title: 'Send by email', onTap: () => Navigator.pop(context)),
      HRow(leading: Icons.ios_share, title: 'More options', onTap: () => Navigator.pop(context)),
    ]),
  ]);
}

class _DownloadSheet extends StatelessWidget {
  const _DownloadSheet();

  @override
  Widget build(BuildContext context) => Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
    Text('Download certificate', style: HText.h2(context)),
    const SizedBox(height: 4),
    Text('A PDF copy is saved to your device.', style: HText.desc(context).copyWith(fontSize: 14)),
    const SizedBox(height: 16),
    HButton('Download PDF', icon: Icons.download, onPressed: () => Navigator.pop(context)),
  ]);
}
