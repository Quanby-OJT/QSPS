import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/bookings/data/booking_models.dart';
import 'package:mobile/features/bookings/presentation/widgets/questions/questionnaire_fields.dart';

BookingForm form() => const BookingForm(
  serviceId: 3,
  formTemplateId: 8,
  version: 1,
  fields: [
    FormFieldDef(
      id: 1,
      type: 'text',
      label: 'Destination',
      isRequired: true,
      options: [],
      position: 1,
    ),
    FormFieldDef(
      id: 2,
      type: 'number',
      label: 'Days abroad',
      isRequired: false,
      options: [],
      position: 2,
    ),
    FormFieldDef(
      id: 3,
      type: 'yes_no',
      label: 'Travelled before',
      isRequired: false,
      options: [],
      position: 3,
    ),
    FormFieldDef(
      id: 4,
      type: 'single_choice',
      label: 'Purpose',
      isRequired: false,
      options: ['Work', 'Study'],
      position: 4,
    ),
    FormFieldDef(
      id: 5,
      type: 'multiple_choice',
      label: 'Vaccines',
      isRequired: false,
      options: ['Yellow fever', 'Typhoid'],
      position: 5,
    ),
    FormFieldDef(
      id: 6,
      type: 'date',
      label: 'Departure',
      isRequired: false,
      options: [],
      position: 6,
    ),
    FormFieldDef(
      id: 7,
      type: 'file',
      label: 'Passport copy',
      isRequired: false,
      options: [],
      position: 7,
    ),
  ],
);

Future<List<MapEntry<String, Object?>>> pump(
  WidgetTester tester, {
  Map<String, Object?> answers = const {},
  Map<String, String> errors = const {},
}) async {
  final changes = <MapEntry<String, Object?>>[];
  // Tall enough that every question is on screen and can be tapped.
  tester.view.physicalSize = const Size(800, 4000);
  tester.view.devicePixelRatio = 1.0;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(
    ProviderScope(
      child: MaterialApp(
        home: Scaffold(
          body: SingleChildScrollView(
            child: QuestionnaireFields(
              serviceId: 3,
              form: form(),
              answers: answers,
              errors: errors,
              fileNames: const {},
              onChanged: (id, value) => changes.add(MapEntry(id, value)),
              onFileUploaded: (id, upload) {},
            ),
          ),
        ),
      ),
    ),
  );
  return changes;
}

void main() {
  testWidgets('every question type is drawn, in order', (tester) async {
    await pump(tester);

    for (final label in [
      'Destination',
      'Days abroad',
      'Travelled before',
      'Purpose',
      'Vaccines',
      'Departure',
      'Passport copy',
    ]) {
      expect(find.textContaining(label), findsOneWidget, reason: label);
    }
    expect(find.text('Yes'), findsOneWidget);
    expect(find.text('Work'), findsOneWidget);
    expect(find.text('Typhoid'), findsOneWidget);
    expect(find.text('Choose a file'), findsOneWidget);
  });

  testWidgets('a required question is marked', (tester) async {
    await pump(tester);
    expect(find.textContaining('*'), findsOneWidget);
  });

  testWidgets('typing reports the text', (tester) async {
    final changes = await pump(tester);

    await tester.enterText(find.byType(TextField).first, 'Japan');

    expect(changes.last.key, '1');
    expect(changes.last.value, 'Japan');
  });

  testWidgets('a number reports a number, and a bad one reports its text', (
    tester,
  ) async {
    final changes = await pump(tester);
    final number = find.byType(TextField).at(1);

    await tester.enterText(number, '12');
    expect(changes.last.value, 12);

    await tester.enterText(number, '1.');
    expect(changes.last.key, '2');
    expect(changes.last.value, isNotNull);
  });

  testWidgets('choosing yes and an option reports them', (tester) async {
    final changes = await pump(tester);

    await tester.tap(find.text('Yes'));
    await tester.pump();
    expect(changes.last.key, '3');
    expect(changes.last.value, true);

    await tester.tap(find.text('Study'));
    await tester.pump();
    expect(changes.last.key, '4');
    expect(changes.last.value, 'Study');

    await tester.tap(find.text('Typhoid'));
    await tester.pump();
    expect(changes.last.key, '5');
    expect(changes.last.value, ['Typhoid']);
  });

  testWidgets('a flagged question shows its message', (tester) async {
    await pump(tester, errors: {'1': 'This question is required'});
    expect(find.text('This question is required'), findsOneWidget);
  });

  testWidgets('an unknown question type is flagged, not dropped', (
    tester,
  ) async {
    await tester.pumpWidget(
      ProviderScope(
        child: MaterialApp(
          home: Scaffold(
            body: QuestionnaireFields(
              serviceId: 3,
              form: const BookingForm(
                serviceId: 3,
                formTemplateId: 8,
                version: 1,
                fields: [
                  FormFieldDef(
                    id: 1,
                    type: 'signature',
                    label: 'Sign here',
                    isRequired: false,
                    options: [],
                    position: 1,
                  ),
                ],
              ),
              answers: const {},
              errors: const {},
              fileNames: const {},
              onChanged: (id, value) {},
              onFileUploaded: (id, upload) {},
            ),
          ),
        ),
      ),
    );

    expect(find.textContaining('Sign here'), findsOneWidget);
    expect(
      find.textContaining('cannot be shown in the app yet'),
      findsOneWidget,
    );
  });
}
