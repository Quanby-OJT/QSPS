import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/history/data/history_cache.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  const storage = FlutterSecureStorage();
  var clock = DateTime.utc(2026, 12, 2, 8);

  setUp(() {
    SharedPreferences.setMockInitialValues({});
    FlutterSecureStorage.setMockInitialValues({});
    clock = DateTime.utc(2026, 12, 2, 8);
  });

  HistoryCache build() => HistoryCache(now: () => clock);

  test('keeps an answer with the time it was saved', () async {
    final cache = build();
    await cache.write('user-1', 'booking.98', {
      'referenceNumber': 'QSPS-261202-R98T4S',
    });

    final entry = await cache.read('user-1', 'booking.98');

    expect(entry, isNotNull);
    expect(entry!.savedAt, DateTime.utc(2026, 12, 2, 8));
    expect((entry.body as Map)['referenceNumber'], 'QSPS-261202-R98T4S');
  });

  test(
    'is encrypted at rest: kept in secure storage, not preferences',
    () async {
      await build().write('user-1', 'booking.98', {'id': 98});

      final secure = await storage.readAll();
      expect(secure.keys, contains('history.v1.user-1.booking.98'));

      final prefs = await SharedPreferences.getInstance();
      expect(
        prefs.getKeys().where((key) => key.startsWith('history.')),
        isEmpty,
      );
    },
  );

  test('knows nothing it was not given', () async {
    expect(await build().read('user-1', 'booking.1'), isNull);
  });

  test('keeps each user\'s copies apart', () async {
    final cache = build();
    await cache.write('user-1', 'bookings', {'for': 'one'});

    expect(await cache.read('user-2', 'bookings'), isNull);
    expect(await cache.read('user-1', 'bookings'), isNotNull);
  });

  test('remove forgets one answer', () async {
    final cache = build();
    await cache.write('user-1', 'booking.5', {'a': 1});
    await cache.write('user-1', 'booking.6', {'a': 2});

    await cache.remove('user-1', 'booking.5');

    expect(await cache.read('user-1', 'booking.5'), isNull);
    expect(await cache.read('user-1', 'booking.6'), isNotNull);
  });

  test('a saved text that cannot be read counts as nothing', () async {
    await storage.write(key: 'history.v1.user-1.booking.9', value: 'not json');
    expect(await build().read('user-1', 'booking.9'), isNull);

    await storage.write(
      key: 'history.v1.user-1.booking.9',
      value: '{"body":1}',
    );
    expect(await build().read('user-1', 'booking.9'), isNull);
  });

  test(
    'keeps the newest ${HistoryCache.maxBookingDetails} booking details',
    () async {
      final cache = build();
      const total = HistoryCache.maxBookingDetails + 3;
      for (var id = 1; id <= total; id++) {
        clock = clock.add(const Duration(minutes: 1));
        await cache.write('user-1', HistoryCache.bookingKey(id), {'id': id});
      }

      // The three oldest are gone, the rest remain.
      for (var id = 1; id <= 3; id++) {
        expect(await cache.read('user-1', HistoryCache.bookingKey(id)), isNull);
      }
      for (var id = 4; id <= total; id++) {
        expect(
          await cache.read('user-1', HistoryCache.bookingKey(id)),
          isNotNull,
        );
      }
    },
  );

  test('pruning one user never touches another', () async {
    final cache = build();
    await cache.write('user-2', HistoryCache.bookingKey(1), {'id': 1});
    for (var id = 1; id <= HistoryCache.maxBookingDetails + 2; id++) {
      clock = clock.add(const Duration(minutes: 1));
      await cache.write('user-1', HistoryCache.bookingKey(id), {'id': id});
    }

    expect(await cache.read('user-2', HistoryCache.bookingKey(1)), isNotNull);
  });

  test('the lists are not counted as booking details', () async {
    final cache = build();
    await cache.write('user-1', HistoryCache.bookingsKey, {'bookings': []});
    await cache.write('user-1', HistoryCache.documentsKey, {'documents': []});
    for (var id = 1; id <= HistoryCache.maxBookingDetails; id++) {
      clock = clock.add(const Duration(minutes: 1));
      await cache.write('user-1', HistoryCache.bookingKey(id), {'id': id});
    }

    expect(await cache.read('user-1', HistoryCache.bookingsKey), isNotNull);
    expect(await cache.read('user-1', HistoryCache.documentsKey), isNotNull);
    expect(await cache.read('user-1', HistoryCache.bookingKey(1)), isNotNull);
  });

  test('signing out deletes every saved copy and nothing else', () async {
    final cache = build();
    await cache.write('user-1', 'bookings', {'a': 1});
    await cache.write('user-2', 'booking.4', {'a': 2});
    await storage.write(key: 'cookie_jar:session', value: 'kept');
    final prefs = await SharedPreferences.getInstance();
    await prefs.setBool('hasCompletedOnboarding', true);
    // A plain-text copy left by an older version of the app.
    await prefs.setString('history.v1.user-1.bookings', '{}');

    await HistoryCache.clearStored();

    final secure = await storage.readAll();
    expect(secure.keys.where((key) => key.startsWith('history.')), isEmpty);
    expect(secure['cookie_jar:session'], 'kept');
    final after = await SharedPreferences.getInstance();
    expect(after.getKeys().where((key) => key.startsWith('history.')), isEmpty);
    expect(after.getBool('hasCompletedOnboarding'), isTrue);
  });

  test('opening the cache drops plain-text copies of an older app', () async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString('history.v1.user-1.bookings', '{}');
    await prefs.setBool('hasCompletedOnboarding', true);

    await HistoryCache.clearLegacy();

    expect(prefs.getString('history.v1.user-1.bookings'), isNull);
    expect(prefs.getBool('hasCompletedOnboarding'), isTrue);
  });
}
