import 'package:shared_preferences/shared_preferences.dart';

/// Whether the client wants push notifications on this phone (MOB-5). On by
/// default: the phone's own permission prompt is the first choice the client
/// makes. Turning it off on the Settings tab removes the phone from the
/// server, so nothing is sent to it.
class PushPreference {
  PushPreference(this._prefs);

  final SharedPreferences _prefs;

  static const key = 'push_notifications_enabled';

  bool get enabled => _prefs.getBool(key) ?? true;

  Future<void> setEnabled(bool value) => _prefs.setBool(key, value);
}
