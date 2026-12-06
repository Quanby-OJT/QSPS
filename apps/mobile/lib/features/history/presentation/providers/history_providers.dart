import 'package:file_picker/file_picker.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/bookings/data/booking_failures.dart';
import 'package:mobile/features/bookings/presentation/providers/bookings_providers.dart';
import 'package:mobile/features/history/data/history_cache.dart';
import 'package:mobile/features/history/data/history_failures.dart';
import 'package:mobile/features/history/data/history_models.dart';
import 'package:mobile/features/history/data/history_repository.dart';
import 'package:mobile/features/history/data/history_service.dart';
import 'package:mobile/features/payments/data/payment_models.dart';
import 'package:mobile/features/payments/presentation/widgets/receipt_pdf_view.dart';
import 'package:mobile/services/api/api_client.dart';

final historyRepositoryProvider = Provider<HistoryRepository>((ref) {
  return HistoryRepository(ref.watch(dioProvider));
});

/// The phone's saved copies. Tests replace this with one over a fake store.
///
/// The copies live in secure storage (encrypted at rest). Opening the cache
/// also deletes any plain-text copy an older version of the app left in
/// shared preferences.
final historyCacheProvider = FutureProvider<HistoryCache>((ref) async {
  await HistoryCache.clearLegacy();
  return HistoryCache();
});

final historyServiceProvider = FutureProvider<HistoryService>((ref) async {
  return HistoryService(
    repository: ref.watch(historyRepositoryProvider),
    cache: await ref.watch(historyCacheProvider.future),
  );
});

/// Runs a read for the signed-in user and turns a failure into [Lookup.failed],
/// so the screen shows its own "try again" and nothing retries behind the
/// user's back.
Future<Lookup<HistoryResult<T>>> _look<T>(
  Ref ref,
  Future<HistoryResult<T>> Function(HistoryService service, String userId) read,
) async {
  final userId = ref.watch(currentUserProvider)?.id;
  if (userId == null) {
    return Lookup<HistoryResult<T>>.failed(
      'Your session has ended. Sign in again to continue.',
    );
  }
  try {
    final service = await ref.watch(historyServiceProvider.future);
    return Lookup<HistoryResult<T>>.loaded(await read(service, userId));
  } on BookingFailure catch (error) {
    return Lookup<HistoryResult<T>>.failed(
      error.message,
      noConnection: serverUnreachable(error),
    );
  } catch (_) {
    return Lookup<HistoryResult<T>>.failed(
      'Something went wrong. Please try again.',
    );
  }
}

/// "My Transactions".
final myBookingsProvider =
    FutureProvider.autoDispose<Lookup<HistoryResult<List<BookingSummary>>>>((
      ref,
    ) {
      return _look(ref, (service, userId) => service.myBookings(userId));
    });

/// One booking's detail, by id.
final bookingDetailProvider = FutureProvider.autoDispose
    .family<Lookup<HistoryResult<BookingDetail>>, int>((ref, bookingId) {
      return _look(
        ref,
        (service, userId) => service.bookingDetail(userId, bookingId),
      );
    });

/// "My Documents".
final myDocumentsProvider =
    FutureProvider.autoDispose<Lookup<HistoryResult<List<DocumentSummary>>>>((
      ref,
    ) {
      return _look(ref, (service, userId) => service.myDocuments(userId));
    });

/// Which document to fetch: its id, and its number for the file name.
typedef DocumentKey = ({int documentId, String documentNumber});

/// A document's PDF, fetched fresh whenever the screen opens.
///
/// Only the document's owner can fetch it; the server answers anyone else with
/// a refusal that becomes [Lookup.failed]. The PDF itself is never kept on the
/// phone.
final documentPdfProvider = FutureProvider.autoDispose
    .family<Lookup<ReceiptFile>, DocumentKey>((ref, key) async {
      final repository = ref.watch(historyRepositoryProvider);
      try {
        return Lookup<ReceiptFile>.loaded(
          await repository.documentPdf(
            documentId: key.documentId,
            documentNumber: key.documentNumber,
          ),
        );
      } on BookingFailure catch (error) {
        return Lookup<ReceiptFile>.failed(
          error.message,
          noConnection: error is HistoryNetworkFailure,
        );
      } catch (_) {
        return const Lookup<ReceiptFile>.failed(
          'Something went wrong. Please try again.',
        );
      }
    });

/// A document's details as last saved with "My Documents", for the document
/// screen to show when its PDF cannot be fetched offline. Null when nothing
/// was saved. Never asks the server.
final savedDocumentProvider = FutureProvider.autoDispose
    .family<HistoryResult<DocumentSummary>?, int>((ref, documentId) async {
      final userId = ref.watch(currentUserProvider)?.id;
      if (userId == null) return null;
      final service = await ref.watch(historyServiceProvider.future);
      return service.savedDocument(userId, documentId);
    });

/// Saves a document where the client chooses. Gives back where it went, or null
/// when the client closed the save dialog.
typedef DocumentSaver = Future<String?> Function(ReceiptFile file);

/// The phone's own "save as" dialog. Tests replace this.
final documentSaverProvider = Provider<DocumentSaver>((ref) => _saveWithPicker);

Future<String?> _saveWithPicker(ReceiptFile file) {
  return FilePicker.platform.saveFile(
    dialogTitle: 'Save document',
    fileName: file.fileName,
    type: FileType.custom,
    allowedExtensions: const ['pdf'],
    bytes: file.bytes,
  );
}

/// Draws a document on screen. Tests replace this, because a PDF renderer needs
/// the phone's own libraries.
typedef DocumentViewBuilder = Widget Function(ReceiptFile file);

final documentViewBuilderProvider = Provider<DocumentViewBuilder>(
  (ref) =>
      (file) => ReceiptPdfView(
        key: ValueKey(file.fileName),
        bytes: file.bytes,
        subject: 'document',
      ),
);
