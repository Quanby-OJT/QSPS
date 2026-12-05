import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/features/payments/data/payment_models.dart';
import 'package:printing/printing.dart';

/// What the e-Receipt screen can do with the PDF besides saving it: hand it to
/// another app, or send it to a printer.
///
/// Both use the phone's own sheets (the Android share sheet and print
/// service, the iOS share sheet and AirPrint), so nothing is uploaded by the
/// app itself.
abstract interface class ReceiptActions {
  /// Opens the share sheet with the PDF attached. [origin] is where the sheet
  /// points from on a tablet. Resolves to false when the phone could not open
  /// the sheet.
  Future<bool> share(ReceiptFile file, {Rect? origin});

  /// Opens the print dialog for the PDF. Resolves to false when the client
  /// closed it without printing.
  Future<bool> printFile(ReceiptFile file);
}

/// The real sheets, through the `printing` plugin.
class PlatformReceiptActions implements ReceiptActions {
  const PlatformReceiptActions();

  @override
  Future<bool> share(ReceiptFile file, {Rect? origin}) {
    return Printing.sharePdf(
      bytes: file.bytes,
      filename: file.fileName,
      bounds: origin,
      subject: 'Bureau of Quarantine e-Receipt',
    );
  }

  @override
  Future<bool> printFile(ReceiptFile file) {
    return Printing.layoutPdf(
      name: file.fileName,
      // The PDF is already laid out by the server: print it as it is.
      dynamicLayout: false,
      onLayout: (_) async => file.bytes,
    );
  }
}

/// Share and print for receipts. Tests replace this, because the sheets need
/// the phone's own services.
final receiptActionsProvider = Provider<ReceiptActions>(
  (ref) => const PlatformReceiptActions(),
);

/// Where [context]'s widget sits on screen, for the share sheet on a tablet.
Rect? originOf(BuildContext context) {
  final box = context.findRenderObject();
  if (box is! RenderBox || !box.hasSize) return null;
  return box.localToGlobal(Offset.zero) & box.size;
}
