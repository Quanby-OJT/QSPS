/// Checks for the profile form. They mirror the server's rules
/// (`UpdateClientProfileSchema`) so a mistake is caught before the request.
/// The server checks again; this is only for a faster answer.
class ProfileValidation {
  ProfileValidation._();

  /// Gender choices offered as chips. Suggestions only: any text is accepted.
  static const genderOptions = [
    'Female',
    'Male',
    'Non-binary',
    'Prefer not to say',
  ];

  /// Spaces and dashes are removed before sending, as on the web.
  static String normalizeMobile(String value) =>
      value.trim().replaceAll(RegExp(r'[\s-]'), '');

  static String? name(String? value) {
    final text = (value ?? '').trim();
    if (text.isEmpty) return 'Name is required';
    if (text.length > 100) return 'Name is too long';
    return null;
  }

  static String? mobile(String? value) {
    final text = normalizeMobile(value ?? '');
    if (!RegExp(r'^\+?\d{10,15}$').hasMatch(text)) {
      return 'Enter a valid mobile number';
    }
    return null;
  }

  /// A real calendar date as `YYYY-MM-DD`, not in the future, not before 1900.
  static String? birthDate(String? value, {DateTime? now}) {
    const message = 'Enter a valid birth date (YYYY-MM-DD)';
    final text = (value ?? '').trim();
    final match = RegExp(r'^(\d{4})-(\d{2})-(\d{2})$').firstMatch(text);
    if (match == null) return message;

    final year = int.parse(match.group(1)!);
    final month = int.parse(match.group(2)!);
    final day = int.parse(match.group(3)!);
    final date = DateTime.utc(year, month, day);
    // DateTime rolls 2026-02-30 over to March; a real date comes back unchanged.
    if (date.year != year || date.month != month || date.day != day) {
      return message;
    }
    if (year < 1900) return message;

    final today = now ?? DateTime.now();
    final todayUtc = DateTime.utc(today.year, today.month, today.day);
    if (date.isAfter(todayUtc)) return message;
    return null;
  }

  static String? nationality(String? value) {
    final text = (value ?? '').trim();
    if (text.length < 2) return 'Nationality is required';
    if (text.length > 60) return 'Nationality is too long';
    return null;
  }

  static String? gender(String? value) {
    final text = (value ?? '').trim();
    if (text.isEmpty) return 'Gender is required';
    if (text.length > 50) return 'Gender is too long';
    return null;
  }
}
