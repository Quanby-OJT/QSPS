import 'dart:convert';

import 'package:shared_preferences/shared_preferences.dart';

/// What was saved for one screen, and when.
class CachedEntry {
  const CachedEntry({required this.body, required this.savedAt});

  /// The server's answer exactly as it came, so it is read the same way again.
  final Object? body;
  final DateTime savedAt;
}

/// The last answers the server gave for the client's bookings and documents,
/// kept on the phone so a booking viewed earlier still opens with no
/// connection.
///
/// Everything is stored under the signed-in user's id and is deleted when the
/// user signs out (see [clearStored]); it never survives a change of user.
/// Only whole server answers are kept, nothing the app made up.
class HistoryCache {
  HistoryCache(this._prefs, {DateTime Function()? now})
    : _now = now ?? DateTime.now;

  final SharedPreferences _prefs;
  final DateTime Function() _now;

  static const String _prefix = 'history.v1.';

  /// How many bookings' details are kept. The oldest go first.
  static const int maxBookingDetails = 30;

  /// Keys for the three kinds of answer.
  static const String bookingsKey = 'bookings';
  static const String documentsKey = 'documents';
  static String bookingKey(int bookingId) => 'booking.$bookingId';

  String _name(String userId, String key) => '$_prefix$userId.$key';

  /// Saves [body] under [key] for [userId], with the time.
  Future<void> write(String userId, String key, Object? body) async {
    final text = jsonEncode({
      'savedAt': _now().toUtc().toIso8601String(),
      'body': body,
    });
    await _prefs.setString(_name(userId, key), text);
    if (key.startsWith('booking.')) await _pruneBookings(userId);
  }

  /// What was saved under [key] for [userId], or null when nothing was, or the
  /// saved text can no longer be read.
  CachedEntry? read(String userId, String key) {
    final text = _prefs.getString(_name(userId, key));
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
    await _prefs.remove(_name(userId, key));
  }

  Future<void> _pruneBookings(String userId) async {
    final keyStart = _name(userId, 'booking.');
    final keys = _prefs.getKeys().where((key) => key.startsWith(keyStart));
    final saved = <String, DateTime>{};
    for (final key in keys) {
      final entry = read(userId, key.substring(_name(userId, '').length));
      // An entry that cannot be read has nothing to show; it goes first.
      saved[key] = entry?.savedAt ?? DateTime.fromMillisecondsSinceEpoch(0);
    }
    if (saved.length <= maxBookingDetails) return;
    final oldestFirst = saved.keys.toList()
      ..sort((a, b) => saved[a]!.compareTo(saved[b]!));
    for (final key in oldestFirst.take(saved.length - maxBookingDetails)) {
      await _prefs.remove(key);
    }
  }

  /// Deletes everything this cache saved, for every user.
  ///
  /// Called when someone signs out. It never throws: signing out must finish
  /// whatever happens here.
  static Future<void> clearStored() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final mine = prefs.getKeys().where((key) => key.startsWith(_prefix));
      for (final key in mine.toList()) {
        await prefs.remove(key);
      }
    } catch (_) {
      // Nothing to do: there is no way to tell the user, and no harm in
      // trying again at the next sign-out.
    }
  }
}
