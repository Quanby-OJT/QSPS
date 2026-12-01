import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/bookings/data/booking_models.dart';
import 'package:mobile/features/bookings/data/form_answers.dart';
import 'package:mobile/features/bookings/presentation/widgets/questions/question_registry.dart';

/// The question types the shared schema defines, read straight from the
/// contracts package so the app cannot drift from it.
///
/// Throws (failing the test that asked) when the file or the list is missing.
List<String> schemaFieldTypes() {
  final file = File(
    '../../packages/contracts/src/modules/v1/forms/forms.schema.ts',
  );
  if (!file.existsSync()) {
    throw StateError(
      'Run flutter test from apps/mobile in the monorepo: the contract test '
      'reads packages/contracts/src/modules/v1/forms/forms.schema.ts.',
    );
  }
  final source = file.readAsStringSync();
  final list = RegExp(
    r'FORM_FIELD_TYPES\s*=\s*\[([^\]]*)\]',
  ).firstMatch(source);
  if (list == null) {
    throw StateError('FORM_FIELD_TYPES was not found in forms.schema.ts');
  }
  return RegExp(
    r'"([a-z_]+)"',
  ).allMatches(list.group(1)!).map((match) => match.group(1)!).toList();
}

void main() {
  test('the schema lists question types', () {
    final types = schemaFieldTypes();
    expect(types, isNotEmpty);
    expect(types, contains('text'));
  });

  test('every question type in the schema has a Flutter renderer', () {
    final types = schemaFieldTypes();
    final missing = types.where(
      (type) => !kQuestionRenderers.containsKey(type),
    );
    expect(
      missing,
      isEmpty,
      reason:
          'FORM_FIELD_TYPES has types the app cannot draw: ${missing.join(', ')}. '
          'Add a renderer to kQuestionRenderers (question_registry.dart).',
    );
  });

  test('every question type in the schema can be checked', () {
    final types = schemaFieldTypes();
    for (final type in types) {
      final field = FormFieldDef(
        id: 1,
        type: type,
        label: 'Question',
        isRequired: true,
        options: const ['A'],
        position: 1,
      );
      final result = checkFormAnswers([field], {'1': 'A'});
      final message = result.fieldErrors['1'] ?? '';
      expect(
        message,
        isNot(contains('cannot be answered in the app yet')),
        reason: 'checkFormAnswers does not know the "$type" type',
      );
    }
  });

  test('the app draws no type the schema does not have', () {
    final types = schemaFieldTypes();
    final extra = kQuestionRenderers.keys.where(
      (type) => !types.contains(type),
    );
    expect(extra, isEmpty);
  });
}
