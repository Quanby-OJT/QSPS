import 'package:dio/dio.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/bookings/data/booking_failures.dart';
import 'package:mobile/features/history/data/history_cache.dart';
import 'package:mobile/features/history/data/history_failures.dart';
import 'package:mobile/features/history/data/history_repository.dart';
import 'package:mobile/features/history/data/history_service.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'samples.dart';

/// A repository the tests control.
class FakeHistoryRepository extends HistoryRepository {
  FakeHistoryRepository() : super(Dio());

  Future<Object?> Function()? onBookings;
  Future<Object?> Function(int bookingId)? onDetail;
  Future<Object?> Function()? onDocuments;

  @override
  Future<Object?> myBookings() => onBookings!();

  @override
  Future<Object?> bookingDetail(int bookingId) => onDetail!(bookingId);

  @override
  Future<Object?> myDocuments() => onDocuments!();
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  late FakeHistoryRepository repository;
  late HistoryCache cache;
  late HistoryService service;
  var clock = DateTime.utc(2026, 12, 2, 8);

  setUp(() async {
    SharedPreferences.setMockInitialValues({});
    FlutterSecureStorage.setMockInitialValues({});
    clock = DateTime.utc(2026, 12, 2, 8);
    repository = FakeHistoryRepository();
    cache = HistoryCache(now: () => clock);
    service = HistoryService(repository: repository, cache: cache);
  });

  group('a booking viewed with a connection', () {
    test('is shown as it is and saved for later', () async {
      repository.onDetail = (_) async => detailJson();

      final result = await service.bookingDetail('user-1', 98);

      expect(result.fromCache, isFalse);
      expect(result.cachedAt, isNull);
      expect(result.value.summary.referenceNumber, 'QSPS-261202-R98T4S');
      expect(await cache.read('user-1', 'booking.98'), isNotNull);
    });

    test('is asked for again every time, never taken from the copy', () async {
      var asked = 0;
      repository.onDetail = (_) async {
        asked++;
        return detailJson();
      };

      await service.bookingDetail('user-1', 98);
      await service.bookingDetail('user-1', 98);

      expect(asked, 2);
    });
  });

  group('a booking viewed earlier, with no connection', () {
    test(
      'still shows its QR code and Reference Number from the copy',
      () async {
        repository.onDetail = (_) async => detailJson();
        await service.bookingDetail('user-1', 98);

        clock = DateTime.utc(2026, 12, 2, 9);
        repository.onDetail = (_) async => throw const HistoryNetworkFailure();
        final result = await service.bookingDetail('user-1', 98);

        expect(result.fromCache, isTrue);
        expect(result.cachedAt, DateTime.utc(2026, 12, 2, 8));
        expect(result.value.summary.referenceNumber, 'QSPS-261202-R98T4S');
        expect(result.value.receipt?.receiptNumber, 'QSPS-R-261202-000033');
      },
    );

    test('shows the copy when the server is down as well', () async {
      repository.onDetail = (_) async => detailJson();
      await service.bookingDetail('user-1', 98);

      repository.onDetail = (_) async =>
          throw const BookingFailure('Bad gateway', status: 502);
      final result = await service.bookingDetail('user-1', 98);

      expect(result.fromCache, isTrue);
    });

    test('says so when the booking was never viewed', () async {
      repository.onDetail = (_) async => throw const HistoryNetworkFailure();

      await expectLater(
        service.bookingDetail('user-1', 98),
        throwsA(isA<HistoryNetworkFailure>()),
      );
    });

    test('never shows another user\'s copy', () async {
      repository.onDetail = (_) async => detailJson();
      await service.bookingDetail('user-1', 98);

      repository.onDetail = (_) async => throw const HistoryNetworkFailure();
      await expectLater(
        service.bookingDetail('user-2', 98),
        throwsA(isA<HistoryNetworkFailure>()),
      );
    });
  });

  group('when the server answers with a refusal', () {
    test(
      'a booking that is no longer the client\'s is not shown from memory',
      () async {
        repository.onDetail = (_) async => detailJson();
        await service.bookingDetail('user-1', 98);

        repository.onDetail = (_) async =>
            throw const BookingFailure('Booking not found', status: 404);
        await expectLater(
          service.bookingDetail('user-1', 98),
          throwsA(isA<BookingFailure>().having((e) => e.status, 'status', 404)),
        );

        // The refusal also deleted the copy, so a later lost connection cannot
        // bring the booking back.
        expect(await cache.read('user-1', 'booking.98'), isNull);
      },
    );

    test(
      'losing the permission to read bookings deletes the copy too',
      () async {
        repository.onBookings = () async => {
          'bookings': [summaryJson()],
        };
        await service.myBookings('user-1');

        repository.onBookings = () async =>
            throw const BookingFailure('Not allowed', status: 403);
        await expectLater(
          service.myBookings('user-1'),
          throwsA(isA<BookingFailure>()),
        );
        expect(await cache.read('user-1', 'bookings'), isNull);
      },
    );

    test(
      'an ended session leaves the copy alone and does not show it',
      () async {
        repository.onDetail = (_) async => detailJson();
        await service.bookingDetail('user-1', 98);

        repository.onDetail = (_) async =>
            throw const BookingFailure('Sign in again', status: 401);
        await expectLater(
          service.bookingDetail('user-1', 98),
          throwsA(isA<BookingFailure>()),
        );
        expect(await cache.read('user-1', 'booking.98'), isNotNull);
      },
    );
  });

  group('answers the app cannot read', () {
    test('a fresh one is refused and not saved', () async {
      repository.onDetail = (_) async => {'id': 98};

      await expectLater(
        service.bookingDetail('user-1', 98),
        throwsA(
          isA<BookingFailure>().having(
            (e) => e.message,
            'message',
            kUnexpectedAnswerMessage,
          ),
        ),
      );
      expect(await cache.read('user-1', 'booking.98'), isNull);
    });

    test('a saved one that no longer reads is dropped', () async {
      await cache.write('user-1', 'booking.98', {'id': 98});
      repository.onDetail = (_) async => throw const HistoryNetworkFailure();

      await expectLater(
        service.bookingDetail('user-1', 98),
        throwsA(isA<HistoryNetworkFailure>()),
      );
      expect(await cache.read('user-1', 'booking.98'), isNull);
    });
  });

  group('the lists', () {
    test(
      'My Transactions comes back from the copy with no connection',
      () async {
        repository.onBookings = () async => {
          'bookings': [
            summaryJson(),
            summaryJson(id: 99, reference: 'QSPS-261201-ABCDEF'),
          ],
        };
        final fresh = await service.myBookings('user-1');
        expect(fresh.value, hasLength(2));
        expect(fresh.fromCache, isFalse);

        repository.onBookings = () async => throw const HistoryNetworkFailure();
        final offline = await service.myBookings('user-1');
        expect(offline.fromCache, isTrue);
        expect(offline.value.map((b) => b.id), [98, 99]);
      },
    );

    test('My Documents comes back from the copy with no connection', () async {
      repository.onDocuments = () async => {
        'documents': [documentJson()],
      };
      await service.myDocuments('user-1');

      repository.onDocuments = () async => throw const HistoryNetworkFailure();
      final offline = await service.myDocuments('user-1');

      expect(offline.fromCache, isTrue);
      expect(offline.value.single.documentNumber, 'PEC-MNL-000012');
    });

    test('a day with no bookings is an empty answer, not an error', () async {
      repository.onBookings = () async => {'bookings': <Object?>[]};
      final result = await service.myBookings('user-1');
      expect(result.value, isEmpty);
    });
  });
}
