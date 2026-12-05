/// Mobile numbers for SMS, with the same rules as the server.
class MobileNumber {
  MobileNumber._();

  /// Turns what the user typed into the international form the server keeps
  /// (`+639171234567`), or null when it is not a number SMS can reach.
  ///
  /// Accepts the Philippine `09...` and `639...` forms and any international
  /// number starting with `+`. Spaces, dashes and brackets are ignored.
  static String? normalize(String? input) {
    final compact = (input ?? '').trim().replaceAll(RegExp(r'[\s()-]'), '');
    final String number;
    if (RegExp(r'^09\d{9}$').hasMatch(compact)) {
      number = '+63${compact.substring(1)}';
    } else if (RegExp(r'^639\d{9}$').hasMatch(compact)) {
      number = '+$compact';
    } else {
      number = compact;
    }
    return RegExp(r'^\+[1-9]\d{9,14}$').hasMatch(number) ? number : null;
  }

  /// Inline error for the mobile number field, or null.
  static String? validate(String? value) {
    if ((value ?? '').trim().isEmpty) return 'Enter your mobile number';
    if (normalize(value) == null) {
      return 'Enter a number like 0917 123 4567 or +63 917 123 4567';
    }
    return null;
  }

  /// A readable form of a stored number: `+63 917 123 4567` for Philippine
  /// mobiles, otherwise unchanged.
  static String display(String number) {
    final match = RegExp(r'^\+63(\d{3})(\d{3})(\d{4})$').firstMatch(number);
    if (match == null) return number;
    return '+63 ${match.group(1)} ${match.group(2)} ${match.group(3)}';
  }
}

/// Six digits, as SMS and authenticator codes are.
String? validateSixDigitCode(String? value) {
  final code = (value ?? '').replaceAll(RegExp(r'\s'), '');
  if (code.isEmpty) return 'Enter the code';
  if (!RegExp(r'^\d{6}$').hasMatch(code)) return 'Enter the 6-digit code';
  return null;
}
