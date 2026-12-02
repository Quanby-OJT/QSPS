import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/bookings/data/booking_models.dart';
import 'package:mobile/features/bookings/data/form_answers.dart';

FormFieldDef field(
  int id,
  String type, {
  bool required = false,
  List<String> options = const [],
}) {
  return FormFieldDef(
    id: id,
    type: type,
    label: 'Question $id',
    isRequired: required,
    options: options,
    position: id,
  );
}

const fileKey =
    'form-uploads/pending/user_1/123e4567-e89b-42d3-a456-426614174000.pdf';

void main() {
  group('required and blank', () {
    test('a blank required question is flagged', () {
      final result = checkFormAnswers(
        [field(1, 'text', required: true)],
        {'1': '   '},
      );
      expect(result.isOk, isFalse);
      expect(result.fieldErrors['1'], 'This question is required');
    });

    test('a missing required question is flagged', () {
      final result = checkFormAnswers([field(1, 'yes_no', required: true)], {});
      expect(result.fieldErrors['1'], 'This question is required');
    });

    test('a blank optional question is left out', () {
      final result = checkFormAnswers([field(1, 'text')], {'1': ''});
      expect(result.isOk, isTrue);
      expect(result.answers, isEmpty);
    });

    test('answers to questions that are not on the form are dropped', () {
      final result = checkFormAnswers(
        [field(1, 'text')],
        {'1': 'hello', '99': 'old question'},
      );
      expect(result.answers, {'1': 'hello'});
    });
  });

  group('types and messages', () {
    test('text is trimmed and limited', () {
      final ok = checkFormAnswers([field(1, 'text')], {'1': '  Ana  '});
      expect(ok.answers, {'1': 'Ana'});

      final tooLong = checkFormAnswers(
        [field(1, 'text')],
        {'1': 'x' * (kMaxTextAnswerLength + 1)},
      );
      expect(tooLong.fieldErrors['1'], 'Use at most 1000 characters');

      final wrongType = checkFormAnswers([field(1, 'text')], {'1': 5});
      expect(wrongType.fieldErrors['1'], 'Enter text');
    });

    test('number', () {
      expect(checkFormAnswers([field(1, 'number')], {'1': 12.5}).answers, {
        '1': 12.5,
      });
      expect(checkFormAnswers([field(1, 'number')], {'1': 0}).answers, {
        '1': 0,
      });
      expect(
        checkFormAnswers([field(1, 'number')], {'1': 'abc'}).fieldErrors['1'],
        'Enter a number',
      );
      expect(
        checkFormAnswers(
          [field(1, 'number')],
          {'1': double.infinity},
        ).fieldErrors['1'],
        'Enter a number',
      );
    });

    test('date must be a real YYYY-MM-DD date', () {
      expect(
        checkFormAnswers([field(1, 'date')], {'1': '2026-12-02'}).isOk,
        isTrue,
      );
      for (final bad in ['2026-02-31', '2026-13-01', '12/02/2026', 'soon']) {
        expect(
          checkFormAnswers([field(1, 'date')], {'1': bad}).fieldErrors['1'],
          'Enter a valid date',
          reason: bad,
        );
      }
    });

    test('yes_no keeps false as an answer', () {
      final result = checkFormAnswers(
        [field(1, 'yes_no', required: true)],
        {'1': false},
      );
      expect(result.isOk, isTrue);
      expect(result.answers, {'1': false});
      expect(
        checkFormAnswers([field(1, 'yes_no')], {'1': 'yes'}).fieldErrors['1'],
        'Choose yes or no',
      );
    });

    test('single_choice must be one of the options', () {
      final f = field(1, 'single_choice', options: ['A', 'B']);
      expect(checkFormAnswers([f], {'1': 'A'}).answers, {'1': 'A'});
      expect(
        checkFormAnswers([f], {'1': 'C'}).fieldErrors['1'],
        'Choose one of the options',
      );
    });

    test('multiple_choice must come from the options, each once', () {
      final f = field(1, 'multiple_choice', options: ['A', 'B', 'C']);
      expect(
        checkFormAnswers(
          [f],
          {
            '1': ['B', 'A', 'B'],
          },
        ).answers,
        {
          '1': ['B', 'A'],
        },
      );
      expect(
        checkFormAnswers(
          [f],
          {
            '1': ['A', 'Z'],
          },
        ).fieldErrors['1'],
        'Choose from the options',
      );
    });

    test('file must be a stored file key', () {
      expect(checkFormAnswers([field(1, 'file')], {'1': fileKey}).answers, {
        '1': fileKey,
      });
      expect(
        checkFormAnswers(
          [field(1, 'file')],
          {'1': '../../etc/passwd'},
        ).fieldErrors['1'],
        'Upload a file',
      );
    });

    test('an unknown question type cannot be answered', () {
      final result = checkFormAnswers([field(1, 'signature')], {'1': 'x'});
      expect(result.isOk, isFalse);
    });

    test('every problem is reported together', () {
      final result = checkFormAnswers(
        [field(1, 'text', required: true), field(2, 'number')],
        {'2': 'x'},
      );
      expect(result.fieldErrors.keys, containsAll(['1', '2']));
    });
  });
}
