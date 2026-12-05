import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/l10n/gen/app_localizations.dart';
import 'package:mobile/shared/widgets/app_text.dart';

/// Localization readiness: user-facing words live in lib/l10n/app_en.arb, not in widget
/// code. Runs from `apps/mobile`, where `flutter test` runs.
///
/// The check covers the first argument of every `Text(` in lib/features: it
/// must not be a string literal. Use `AppText(AppString.key)` for a plain
/// string and `Text(context.l10n.key(value))` for one with values in it.
void main() {
  /// Text that holds only values joined by punctuation, no words to
  /// translate. Matched against the literal's source.
  const allowed = <String>{
    // "1." numbering of the next steps.
    r"'${i + 1}.'",
    // "Physical Examination · Manila"
    r"'${document.serviceName} · ${document.locationName}'",
    // "Manila · Wednesday, December 2, 2026"
    r"'${first.locationName} · ${dateLabel(manilaDateKey(first.startsAt))}'",
  };

  /// Every `Text(` whose first argument is a string literal, as
  /// "path:line: literal".
  List<String> rawTextLiterals(String dir) {
    final call = RegExp(
      r'''(?<![A-Za-z0-9_.$])Text\(\s*(r?'[^'\n]*'|r?"[^"\n]*")''',
    );
    final hits = <String>[];
    final files = Directory(dir)
        .listSync(recursive: true)
        .whereType<File>()
        .where((f) => f.path.endsWith('.dart'))
        .where((f) => !f.path.endsWith('.g.dart'))
        .where((f) => !f.path.endsWith('.freezed.dart'));
    for (final file in files) {
      final source = file.readAsStringSync();
      for (final match in call.allMatches(source)) {
        final literal = match.group(1)!;
        if (allowed.contains(literal)) continue;
        final line = '\n'.allMatches(source.substring(0, match.start)).length;
        hits.add('${file.path}:${line + 1}: $literal');
      }
    }
    return hits;
  }

  test('no string literal is passed to Text( in lib/features', () {
    final hits = rawTextLiterals('lib/features');
    expect(
      hits,
      isEmpty,
      reason:
          'Move these to lib/l10n/app_en.arb (AppText / context.l10n):\n'
          '${hits.join('\n')}',
    );
  });

  test('the check catches a literal', () {
    final dir = Directory.systemTemp.createTempSync('l10n_check');
    addTearDown(() => dir.deleteSync(recursive: true));
    File('${dir.path}/screen.dart').writeAsStringSync(
      "final a = Text('Hello');\n"
      'final b = Text(\n  "Hi",\n);\n'
      'final c = AppText(AppString.account);\n'
      "final d = SelectableText('code');\n",
    );
    expect(rawTextLiterals(dir.path), hasLength(2));
  });

  test('every AppString has an English string in app_en.arb', () {
    final arb =
        jsonDecode(File('lib/l10n/app_en.arb').readAsStringSync())
            as Map<String, Object?>;
    final english = lookupAppLocalizations(const Locale('en'));
    for (final string in AppString.values) {
      expect(arb[string.name], isA<String>(), reason: string.name);
      expect(string.resolve(english), arb[string.name], reason: string.name);
    }
  });

  testWidgets('AppText shows the English string, with or without delegates', (
    tester,
  ) async {
    await tester.pumpWidget(
      const MaterialApp(
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        home: AppText(AppString.bookAnAppointment),
      ),
    );
    expect(find.text('Book an appointment'), findsOneWidget);

    // A bare MaterialApp (as many widget tests use) falls back to English.
    await tester.pumpWidget(
      const MaterialApp(home: AppText(AppString.bookAnAppointment)),
    );
    expect(find.text('Book an appointment'), findsOneWidget);
  });

  testWidgets('an unsupported phone language falls back to English', (
    tester,
  ) async {
    await tester.pumpWidget(
      const MaterialApp(
        locale: Locale('fil'),
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        home: AppText(AppString.bookAnAppointment),
      ),
    );
    expect(find.text('Book an appointment'), findsOneWidget);
  });
}
