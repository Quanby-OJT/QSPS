import 'package:mobile/features/bookings/presentation/widgets/questions/question_field_data.dart';
import 'package:mobile/features/bookings/presentation/widgets/questions/question_fields.dart';

/// The widget for each question type the shared field schema defines
/// (`FORM_FIELD_TYPES` in `packages/contracts`).
///
/// A contract test fails when the schema gains a type that has no entry here,
/// so a new question type cannot reach the app without a renderer.
final Map<String, QuestionBuilder> kQuestionRenderers = {
  'text': (data) => TextQuestion(data: data),
  'number': (data) => NumberQuestion(data: data),
  'date': (data) => DateQuestion(data: data),
  'single_choice': (data) => SingleChoiceQuestion(data: data),
  'multiple_choice': (data) => MultipleChoiceQuestion(data: data),
  'yes_no': (data) => YesNoQuestion(data: data),
  'file': (data) => FileQuestion(data: data),
};
