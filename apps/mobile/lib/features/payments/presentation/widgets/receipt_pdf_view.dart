import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:pdfx/pdfx.dart';

/// Shows a PDF held in memory, with pinch to zoom.
///
/// If the phone cannot draw it, a short note replaces the page. The receipt can
/// still be downloaded and opened in another app.
class ReceiptPdfView extends StatefulWidget {
  const ReceiptPdfView({
    super.key,
    required this.bytes,
    this.subject = 'e-Receipt',
  });

  final Uint8List bytes;

  /// What the file is called in the note shown when it cannot be drawn.
  final String subject;

  @override
  State<ReceiptPdfView> createState() => _ReceiptPdfViewState();
}

class _ReceiptPdfViewState extends State<ReceiptPdfView> {
  late final PdfControllerPinch _controller;
  bool _failed = false;

  @override
  void initState() {
    super.initState();
    final document = PdfDocument.openData(widget.bytes);
    // Keep the error here so a bad file shows a note and not a red screen.
    document.then<void>(
      (_) {},
      onError: (Object _) {
        if (mounted) setState(() => _failed = true);
      },
    );
    _controller = PdfControllerPinch(document: document);
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (_failed) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(AppSpacing.s24),
          child: Text(
            'We could not show the ${widget.subject} on this phone. You can still '
            'download it and open it in another app.',
            textAlign: TextAlign.center,
            style: Theme.of(context).textTheme.bodyMedium,
          ),
        ),
      );
    }
    return PdfViewPinch(controller: _controller);
  }
}
