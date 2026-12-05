/// Client-side auth field rules.
///
/// The login and register forms enforced a 6-character password minimum while
/// the server requires 8 (`register.schema.ts`). A user could satisfy the form
/// and still be rejected, with the mismatch surfacing as a server error rather
/// than inline validation.
///
/// Kept in one place so the two screens cannot drift from each other again.
/// The server remains the authority; this only stops the form accepting input
/// the server will certainly refuse.
class AuthValidation {
  AuthValidation._();

  /// Must match `passwordMinLength` in the backend register schema.
  static const int passwordMinLength = 8;

  /// Better Auth's default upper limit.
  static const int passwordMaxLength = 128;

  /// The rule shown under a new-password field before anything is typed.
  static const String passwordRules = 'At least $passwordMinLength characters.';

  /// Inline error for a password field, or null when acceptable.
  static String? password(String? value) {
    if (value == null || value.isEmpty) return 'Please enter your password';
    if (value.length < passwordMinLength) {
      return 'Password must be at least $passwordMinLength characters';
    }
    if (value.length > passwordMaxLength) {
      return 'Password must be at most $passwordMaxLength characters';
    }
    return null;
  }

  /// Inline error for a "type it again" field.
  static String? confirmPassword(String? value, String password) {
    if (value == null || value.isEmpty) {
      return 'Please type your password again';
    }
    if (value != password) return 'Passwords do not match';
    return null;
  }

  static final RegExp _email = RegExp(r'^[^\s@]+@[^\s@]+\.[^\s@]+$');

  /// Inline error for an email field, or null when it looks like an address.
  static String? email(String? value) {
    final text = value?.trim() ?? '';
    if (text.isEmpty) return 'Please enter your email';
    if (!_email.hasMatch(text)) {
      return 'Enter an email like name@example.com';
    }
    return null;
  }

  /// Inline error for a name field.
  static String? name(String? value) {
    if (value == null || value.trim().isEmpty) return 'Please enter your name';
    return null;
  }
}
