import 'package:flutter/material.dart';
import 'package:mobile/features/bookings/data/booking_models.dart';
import 'package:mobile/features/bookings/presentation/widgets/questions/question_field_data.dart';
import 'package:mobile/features/bookings/presentation/widgets/questions/question_registry.dart';
import 'package:mobile/features/bookings/presentation/widgets/questions/question_scaffold.dart';

/// One Service's questionnaire, drawn from its field schema in order. Each
/// question is built by the renderer for its type.
class QuestionnaireFields extends StatelessWidget {
  const QuestionnaireFields({
    super.key,
    required this.serviceId,
    required this.form,
    required this.answers,
    required this.errors,
    required this.fileNames,
    required this.onChanged,
    required this.onFileUploaded,
  });

  final int serviceId;
  final BookingForm form;
  final Map<String, Object?> answers;
  final Map<String, String> errors;

  /// Uploaded file names, by "serviceId:questionId".
  final Map<String, String> fileNames;

  final void Function(String fieldId, Object? value) onChanged;
  final void Function(String fieldId, FormUpload upload) onFileUploaded;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        for (final field in form.fields)
          KeyedSubtree(
            key: ValueKey('question-$serviceId-${field.id}'),
            child: _build(field),
          ),
      ],
    );
  }

  Widget _build(FormFieldDef field) {
    final builder = kQuestionRenderers[field.type];
    if (builder == null) {
      return QuestionScaffold(
        field: field,
        error:
            errors[field.key] ?? 'This question cannot be shown in the app yet',
        child: const SizedBox.shrink(),
      );
    }
    return builder(
      QuestionFieldData(
        field: field,
        value: answers[field.key],
        error: errors[field.key],
        onChanged: (value) => onChanged(field.key, value),
        fileName: fileNames['$serviceId:${field.key}'],
        onFileUploaded: (upload) => onFileUploaded(field.key, upload),
      ),
    );
  }
}
