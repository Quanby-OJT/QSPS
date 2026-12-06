import 'package:mobile/features/bookings/data/booking_failures.dart';
import 'package:mobile/features/bookings/data/booking_models.dart';
import 'package:mobile/features/history/data/history_cache.dart';
import 'package:mobile/features/history/data/history_failures.dart';
import 'package:mobile/features/history/data/history_models.dart';
import 'package:mobile/features/history/data/history_repository.dart';

/// An answer for a screen, and where it came from.
class HistoryResult<T> {
  const HistoryResult.fresh(this.value) : cachedAt = null;
  const HistoryResult.cached(this.value, DateTime this.cachedAt);

  final T value;

  /// When the phone saved this copy, or null when the server just gave it.
  final DateTime? cachedAt;

  /// The screen marks a saved copy as possibly out of date.
  bool get fromCache => cachedAt != null;
}

/// Reads bookings and documents through the phone's saved copy.
///
/// Every read asks the server first. A good answer is saved and shown. When the
/// server cannot be reached, the last saved copy is shown instead, marked as
/// saved. When the server answers with a refusal, nothing old is shown (a
/// booking that is "not found" must not appear from memory), and the saved
/// copy of that booking is deleted if the refusal says it is no longer the
/// client's.
class HistoryService {
  HistoryService({required this.repository, required this.cache});

  final HistoryRepository repository;
  final HistoryCache cache;

  Future<HistoryResult<List<BookingSummary>>> myBookings(String userId) {
    return _readThrough(
      userId: userId,
      key: HistoryCache.bookingsKey,
      fetch: repository.myBookings,
      parse: readMyBookings,
    );
  }

  Future<HistoryResult<BookingDetail>> bookingDetail(
    String userId,
    int bookingId,
  ) {
    return _readThrough(
      userId: userId,
      key: HistoryCache.bookingKey(bookingId),
      fetch: () => repository.bookingDetail(bookingId),
      parse: (body) => BookingDetail.fromJson(asJsonMap(body)),
    );
  }

  Future<HistoryResult<List<DocumentSummary>>> myDocuments(String userId) {
    return _readThrough(
      userId: userId,
      key: HistoryCache.documentsKey,
      fetch: repository.myDocuments,
      parse: readMyDocuments,
    );
  }

  /// One document's details as last saved with "My Documents", or null when
  /// none were. Never asks the server: this is what the document screen shows
  /// when the PDF cannot be fetched offline.
  Future<HistoryResult<DocumentSummary>?> savedDocument(
    String userId,
    int documentId,
  ) async {
    final saved = await cache.read(userId, HistoryCache.documentsKey);
    if (saved == null) return null;
    try {
      for (final document in readMyDocuments(saved.body)) {
        if (document.id == documentId) {
          return HistoryResult<DocumentSummary>.cached(document, saved.savedAt);
        }
      }
    } catch (_) {
      // A copy this version of the app cannot read has nothing to show.
    }
    return null;
  }

  Future<HistoryResult<T>> _readThrough<T>({
    required String userId,
    required String key,
    required Future<Object?> Function() fetch,
    required T Function(Object? body) parse,
  }) async {
    try {
      final body = await fetch();
      final value = _read(() => parse(body));
      await _save(userId, key, body);
      return HistoryResult<T>.fresh(value);
    } on BookingFailure catch (failure) {
      if (serverUnreachable(failure)) {
        final saved = await cache.read(userId, key);
        if (saved != null) {
          try {
            return HistoryResult<T>.cached(parse(saved.body), saved.savedAt);
          } catch (_) {
            // A copy this version of the app cannot read is worth nothing.
            await cache.remove(userId, key);
          }
        }
      } else if (failure.status == 403 || failure.status == 404) {
        await cache.remove(userId, key);
      }
      rethrow;
    }
  }

  /// Reads a fresh answer, turning a malformed one into a [BookingFailure].
  T _read<T>(T Function() parse) {
    try {
      return parse();
    } on FormatException {
      throw const BookingFailure(kUnexpectedAnswerMessage);
    } on TypeError {
      throw const BookingFailure(kUnexpectedAnswerMessage);
    }
  }

  /// Saving is a courtesy: if the phone cannot store the copy, the screen still
  /// shows the answer it has.
  Future<void> _save(String userId, String key, Object? body) async {
    try {
      await cache.write(userId, key, body);
    } catch (_) {}
  }
}
