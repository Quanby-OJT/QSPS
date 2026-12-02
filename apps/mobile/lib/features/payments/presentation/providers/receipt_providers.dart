import 'package:file_picker/file_picker.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/features/bookings/data/booking_failures.dart';
import 'package:mobile/features/bookings/presentation/providers/bookings_providers.dart';
import 'package:mobile/features/payments/data/payment_models.dart';
import 'package:mobile/features/payments/presentation/providers/payments_providers.dart';
import 'package:mobile/features/payments/presentation/widgets/receipt_pdf_view.dart';

/// Which receipt to fetch: the payment, and its number for the file name.
typedef ReceiptKey = ({int paymentId, String receiptNumber});

/// The e-Receipt PDF, fetched fresh whenever the screen opens.
///
/// Only the payment's owner can fetch it; the server answers anyone else, and
/// a payment with no receipt yet, with a refusal that becomes [Lookup.failed].
final receiptProvider = FutureProvider.autoDispose
    .family<Lookup<ReceiptFile>, ReceiptKey>((ref, key) async {
      final repository = ref.watch(paymentsRepositoryProvider);
      try {
        return Lookup<ReceiptFile>.loaded(
          await repository.receipt(
            paymentId: key.paymentId,
            receiptNumber: key.receiptNumber,
          ),
        );
      } on BookingFailure catch (error) {
        return Lookup<ReceiptFile>.failed(error.message);
      } catch (_) {
        return const Lookup<ReceiptFile>.failed(
          'Something went wrong. Please try again.',
        );
      }
    });

/// Saves a receipt where the client chooses. Gives back where it went, or null
/// when the client closed the save dialog.
typedef ReceiptSaver = Future<String?> Function(ReceiptFile file);

/// The phone's own "save as" dialog. Tests replace this.
final receiptSaverProvider = Provider<ReceiptSaver>((ref) => _saveWithPicker);

Future<String?> _saveWithPicker(ReceiptFile file) {
  return FilePicker.platform.saveFile(
    dialogTitle: 'Save e-Receipt',
    fileName: file.fileName,
    type: FileType.custom,
    allowedExtensions: const ['pdf'],
    bytes: file.bytes,
  );
}

/// Draws a receipt on screen. Tests replace this, because a PDF renderer needs
/// the phone's own libraries.
typedef ReceiptViewBuilder = Widget Function(ReceiptFile file);

final receiptViewBuilderProvider = Provider<ReceiptViewBuilder>(
  (ref) =>
      (file) => ReceiptPdfView(key: ValueKey(file.fileName), bytes: file.bytes),
);
