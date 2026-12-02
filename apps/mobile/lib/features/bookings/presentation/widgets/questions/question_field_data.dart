import 'package:flutter/widgets.dart';
import 'package:mobile/features/bookings/data/booking_models.dart';

/// What one question's widget needs to draw itself and report an answer.
class QuestionFieldData {
  const QuestionFieldData({
    required this.field,
    required this.value,
    required this.error,
    required this.onChanged,
    required this.fileName,
    required this.onFileUploaded,
  });

  final FormFieldDef field;

  /// The answer so far: text, a number, true/false, the chosen options, a file
  /// key, or null.
  final Object? value;

  /// The message under the question, when it is flagged.
  final String? error;

  final ValueChanged<Object?> onChanged;

  /// The name of the uploaded file, for a file question.
  final String? fileName;

  /// A file question reports its stored file here.
  final ValueChanged<FormUpload> onFileUploaded;
}

/// Builds the widget for one question type.
typedef QuestionBuilder = Widget Function(QuestionFieldData data);
