import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

/// RON-268 AC1 / RON-269 AC1 guard: widgets read colours, font sizes and
/// feedback from the design system, never from raw values or a second toast
/// package. Runs from `apps/mobile` (where `flutter test` runs).
void main() {
  final themeDir =
      'lib${Platform.pathSeparator}core${Platform.pathSeparator}theme';

  List<File> dartSources() => Directory('lib')
      .listSync(recursive: true)
      .whereType<File>()
      .where((f) => f.path.endsWith('.dart'))
      .where((f) => !f.path.endsWith('.g.dart'))
      .where((f) => !f.path.endsWith('.freezed.dart'))
      .toList();

  bool inThemeFiles(File f) => f.path.contains(themeDir);

  /// Lines (outside comments) that match [pattern], as "path:line: text".
  List<String> offenders(
    RegExp pattern, {
    bool Function(File file)? skip,
    bool Function(String line)? allow,
  }) {
    final hits = <String>[];
    for (final file in dartSources()) {
      if (skip != null && skip(file)) continue;
      final lines = file.readAsLinesSync();
      for (var i = 0; i < lines.length; i++) {
        final line = lines[i];
        if (line.trimLeft().startsWith('//')) continue;
        if (!pattern.hasMatch(line)) continue;
        if (allow != null && allow(line)) continue;
        hits.add('${file.path}:${i + 1}: ${line.trim()}');
      }
    }
    return hits;
  }

  test('no raw Colors.* outside the theme files', () {
    final hits = offenders(
      RegExp(r'(?<![A-Za-z_])Colors\.(?!transparent\b)'),
      skip: inThemeFiles,
    );
    expect(hits, isEmpty, reason: hits.join('\n'));
  });

  test('no Color(0x..) literals outside the theme files', () {
    final hits = offenders(
      RegExp(r'(?<![A-Za-z_])Color\(\s*0x|Color\.from(ARGB|RGBO)\('),
      skip: inThemeFiles,
    );
    expect(hits, isEmpty, reason: hits.join('\n'));
  });

  test('only one toast API: no toast packages, no direct snack bars', () {
    final hits = offenders(
      RegExp(
        r'toastification|awesome_snackbar_content|AwesomeSnackbarContent|'
        r'showSnackBar\(|fluttertoast',
      ),
      skip: (f) => f.path.endsWith('app_toast.dart'),
    );
    expect(hits, isEmpty, reason: hits.join('\n'));

    final pubspec = File('pubspec.yaml').readAsStringSync();
    expect(pubspec, isNot(contains('toastification')));
    expect(pubspec, isNot(contains('awesome_snackbar_content')));
  });

  test('confirm and info dialogs all go through AppDialog', () {
    final hits = offenders(
      RegExp(r'AlertDialog\(|showDialog<|showDialog\('),
      skip: (f) => f.path.endsWith('app_dialog.dart'),
    );
    expect(hits, isEmpty, reason: hits.join('\n'));
  });

  test('no one-off font sizes outside the theme files', () {
    final hits = offenders(RegExp(r'fontSize\s*:'), skip: inThemeFiles);
    expect(hits, isEmpty, reason: hits.join('\n'));
  });
}
