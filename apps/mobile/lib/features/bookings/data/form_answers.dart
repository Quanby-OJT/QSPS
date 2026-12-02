import 'package:mobile/features/bookings/data/booking_models.dart';

/// Longest text answer, in characters.
const int kMaxTextAnswerLength = 1000;

/// Largest file a client may upload as an answer.
const int kFormUploadMaxBytes = 5 * 1024 * 1024;

/// File types accepted as answers.
const List<String> kFormUploadContentTypes = [
  'application/pdf',
  'image/jpeg',
  'image/png',
];

/// Where an uploaded answer is stored: under the uploader's own folder, with a
/// random name. A file answer holds this key.
final RegExp kFormUploadKeyPattern = RegExp(
  r'^form-uploads/(?:pending/)?[A-Za-z0-9_-]{1,64}/'
  r'[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
  r'\.(pdf|jpg|png)$',
);

/// The result of checking a questionnaire's answers.
class AnswerCheck {
  const AnswerCheck.ok(Map<String, Object?> this.answers)
    : fieldErrors = const <String, String>{};
  const AnswerCheck.invalid(this.fieldErrors) : answers = null;

  /// The cleaned answers to send, when everything is valid.
  final Map<String, Object?>? answers;

  /// Question id to the message shown under it, when something is not.
  final Map<String, String> fieldErrors;

  bool get isOk => answers != null;
}

final RegExp _datePattern = RegExp(r'^\d{4}-\d{2}-\d{2}$');

/// A calendar date that exists, written YYYY-MM-DD.
bool isRealDate(String value) {
  if (!_datePattern.hasMatch(value)) return false;
  final year = int.parse(value.substring(0, 4));
  final month = int.parse(value.substring(5, 7));
  final day = int.parse(value.substring(8, 10));
  final date = DateTime.utc(year, month, day);
  // DateTime rolls 31 February into March, so a real date reads back the same.
  return date.year == year && date.month == month && date.day == day;
}

bool _isBlank(Object? value) {
  return value == null ||
      (value is String && value.trim().isEmpty) ||
      (value is List && value.isEmpty);
}

/// The cleaned answer, or the message to show under the question.
({Object? value, String? error}) _checkOne(FormFieldDef field, Object? value) {
  switch (field.type) {
    case 'text':
      if (value is! String) return (value: null, error: 'Enter text');
      final text = value.trim();
      if (text.length > kMaxTextAnswerLength) {
        return (
          value: null,
          error: 'Use at most $kMaxTextAnswerLength characters',
        );
      }
      return (value: text, error: null);
    case 'number':
      if (value is num && value.isFinite) return (value: value, error: null);
      return (value: null, error: 'Enter a number');
    case 'date':
      if (value is String && isRealDate(value)) {
        return (value: value, error: null);
      }
      return (value: null, error: 'Enter a valid date');
    case 'yes_no':
      if (value is bool) return (value: value, error: null);
      return (value: null, error: 'Choose yes or no');
    case 'single_choice':
      if (value is String && field.options.contains(value)) {
        return (value: value, error: null);
      }
      return (value: null, error: 'Choose one of the options');
    case 'multiple_choice':
      if (value is List &&
          value.every(
            (item) => item is String && field.options.contains(item),
          )) {
        // Each option once, in the order chosen.
        return (value: value.cast<String>().toSet().toList(), error: null);
      }
      return (value: null, error: 'Choose from the options');
    case 'file':
      if (value is String && kFormUploadKeyPattern.hasMatch(value)) {
        return (value: value, error: null);
      }
      return (value: null, error: 'Upload a file');
    default:
      return (
        value: null,
        error: 'This question cannot be answered in the app yet',
      );
  }
}

/// Checks answers against one questionnaire with the same rules and messages
/// the web and the API use, so each invalid question is flagged before
/// anything is sent.
///
/// Required questions must be answered and every answer must have its
/// question's type. Answers to questions not on this version are dropped, and
/// a blank optional answer is left out.
AnswerCheck checkFormAnswers(
  List<FormFieldDef> fields,
  Map<String, Object?> answers,
) {
  final clean = <String, Object?>{};
  final fieldErrors = <String, String>{};
  for (final field in fields) {
    final key = field.key;
    final value = answers[key];
    if (_isBlank(value)) {
      if (field.isRequired) fieldErrors[key] = 'This question is required';
      continue;
    }
    final result = _checkOne(field, value);
    final error = result.error;
    if (error != null) {
      fieldErrors[key] = error;
    } else {
      clean[key] = result.value;
    }
  }
  return fieldErrors.isEmpty
      ? AnswerCheck.ok(clean)
      : AnswerCheck.invalid(fieldErrors);
}
