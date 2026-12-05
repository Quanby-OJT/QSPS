import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/flex_theme_config.dart';
import 'package:mobile/features/bookings/data/booking_models.dart';
import 'package:mobile/features/bookings/presentation/widgets/questions/question_scaffold.dart';
import 'package:mobile/features/bookings/presentation/widgets/questions/questionnaire_fields.dart';

/// RON-273: a booking question with an error is shown once, announced, and
/// scrolled to with the cursor in it.
void main() {
  const form = BookingForm(
    serviceId: 3,
    formTemplateId: 8,
    version: 1,
    fields: [
      FormFieldDef(
        id: 1,
        type: 'yes_no',
        label: 'Travelled before',
        isRequired: false,
        options: [],
        position: 1,
      ),
      FormFieldDef(
        id: 2,
        type: 'text',
        label: 'Destination',
        isRequired: true,
        options: [],
        position: 2,
      ),
    ],
  );

  testWidgets('the first question with an error is revealed and focused', (
    tester,
  ) async {
    late BuildContext root;
    await tester.pumpWidget(
      ProviderScope(
        child: MaterialApp(
          theme: FlexThemeConfig.light(),
          home: Scaffold(
            body: Builder(
              builder: (context) {
                root = context;
                // Like the wizard: one scroll view, every question built.
                return SingleChildScrollView(
                  child: Column(
                    children: [
                      const SizedBox(height: 2000),
                      QuestionnaireFields(
                        serviceId: 3,
                        form: form,
                        answers: const {},
                        errors: const {'2': 'This answer is required'},
                        fileNames: const {},
                        onChanged: (_, _) {},
                        onFileUploaded: (_, _) {},
                      ),
                    ],
                  ),
                );
              },
            ),
          ),
        ),
      ),
    );

    expect(revealFirstQuestionError(root), isTrue);
    await tester.pumpAndSettle();

    final error = find.text('This answer is required');
    expect(error, findsOneWidget);
    expect(tester.getRect(error).bottom, lessThan(600));
    final editable = tester.widget<EditableText>(find.byType(EditableText));
    expect(editable.focusNode.hasFocus, isTrue);
    expect(
      find.ancestor(
        of: error,
        matching: find.byWidgetPredicate(
          (w) => w is Semantics && (w.properties.liveRegion ?? false),
        ),
      ),
      findsOneWidget,
    );
  });

  testWidgets('no error: nothing moves', (tester) async {
    late BuildContext root;
    await tester.pumpWidget(
      ProviderScope(
        child: MaterialApp(
          home: Scaffold(
            body: Builder(
              builder: (context) {
                root = context;
                return QuestionnaireFields(
                  serviceId: 3,
                  form: form,
                  answers: const {},
                  errors: const {},
                  fileNames: const {},
                  onChanged: (_, _) {},
                  onFileUploaded: (_, _) {},
                );
              },
            ),
          ),
        ),
      ),
    );
    expect(revealFirstQuestionError(root), isFalse);
  });
}
