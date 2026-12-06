import 'dart:convert';

import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// What was saved for one screen, and when.
class CachedEntry {
  const CachedEntry({required this.body, required this.savedAt});

  /// The server's answer exactly as it came, so it is read the same way again.
  final Object? body;
  final DateTime savedAt;
}

/// The last answers the server gave for the client's bookings and documents,
/// kept on the phone so a booking viewed earlier (its QR code and Reference
/// Number included) still opens with no connection. This is the mobile app's
/// read-only offline mode (R023): nothing is ever written from a saved copy.
///
/// The copies are encrypted at rest: they live in the platform's secure
/// storage (Android Keystore, iOS Keychain), the same store as the session
/// cookie, because a booking carries the client's Reference Number, services
/// and documents.
///
/// Everything is stored under the signed-in user's id and is deleted when the
/// user signs out (see [clearStored]); it never survives a change of user.
/// Only whole server answers are kept, nothing the app made up.
class HistoryCache {
  HistoryCache({FlutterSecureStorage? storage, DateTime Function()? now})
    : _storage = storage ?? const FlutterSecureStorage(),
      _now = now ?? DateTime.now;

  final FlutterSecureStorage _storage;
  final DateTime Function() _now;

  /// Every key this cache writes starts with this, in secure storage.
  static const String prefix = 'history.v1.';

  /// How many bookings' details are kept. The oldest go first.
  static const int maxBookingDetails = 30;

  /// Keys for the three kinds of answer.
  static const String bookingsKey = 'bookings';
  static const String documentsKey = 'documents';
  static String bookingKey(int bookingId) => 'booking.$bookingId';

  /// The stored name of [key] for [userId].
  static String storedName(String userId, String key) => '$prefix$userId.$key';

  /// Saves [body] under [key] for [userId], with the time.
  Future<void> write(String userId, String key, Object? body) async {
    final text = jsonEncode({
      'savedAt': _now().toUtc().toIso8601String(),
      'body': body,
    });
    await _storage.write(key: storedName(userId, key), value: text);
    if (key.startsWith('booking.')) await _pruneBookings(userId);
  }

  /// What was saved under [key] for [userId], or null when nothing was, or the
  /// saved text can no longer be read.
  Future<CachedEntry?> read(String userId, String key) async {
    try {
      return _decode(await _storage.read(key: storedName(userId, key)));
    } catch (_) {
      // A store the phone cannot open counts as empty.
      return null;
    }
  }

  static CachedEntry? _decode(String? text) {
    if (text == null) return null;
    try {
      final decoded = jsonDecode(text);
      if (decoded is! Map) return null;
      final savedAt = DateTime.tryParse('${decoded['savedAt']}');
      if (savedAt == null) return null;
      return CachedEntry(body: decoded['body'], savedAt: savedAt.toUtc());
    } catch (_) {
      return null;
    }
  }

  Future<void> remove(String userId, String key) async {
    await _storage.delete(key: storedName(userId, key));
  }

  Future<void> _pruneBookings(String userId) async {
    final keyStart = storedName(userId, 'booking.');
    final all = await _storage.readAll();
    final saved = <String, DateTime>{};
    for (final entry in all.entries) {
      if (!entry.key.startsWith(keyStart)) continue;
      // An entry that cannot be read has nothing to show; it goes first.
      saved[entry.key] =
          _decode(entry.value)?.savedAt ??
          DateTime.fromMillisecondsSinceEpoch(0);
    }
    if (saved.length <= maxBookingDetails) return;
    final oldestFirst = saved.keys.toList()
      ..sort((a, b) => saved[a]!.compareTo(saved[b]!));
    for (final key in oldestFirst.take(saved.length - maxBookingDetails)) {
      await _storage.delete(key: key);
    }
  }

  /// Deletes everything this cache saved, for every user, and any copy an
  /// older version of the app left in plain shared preferences.
  ///
  /// Called when someone signs out. It never throws: signing out must finish
  /// whatever happens here.
  static Future<void> clearStored({FlutterSecureStorage? storage}) async {
    try {
      final secure = storage ?? const FlutterSecureStorage();
      final all = await secure.readAll();
      final mine = all.keys.where((key) => key.startsWith(prefix)).toList();
      for (final key in mine) {
        await secure.delete(key: key);
      }
    } catch (_) {
      // Nothing to do: there is no way to tell the user, and no harm in
      // trying again at the next sign-out.
    }
    await clearLegacy();
  }

  /// Deletes the plain-text copies an older version of the app kept in shared
  /// preferences (same key prefix). Run when the cache is first opened and at
  /// sign-out. Never throws.
  static Future<void> clearLegacy() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final old = prefs.getKeys().where((key) => key.startsWith(prefix));
      for (final key in old.toList()) {
        await prefs.remove(key);
      }
    } catch (_) {}
  }
}
