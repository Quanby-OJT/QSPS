import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:intl/intl.dart';
import 'package:mobile/features/bookings/data/booking_format.dart';
import 'package:mobile/features/bookings/data/manila_time.dart';

/// Localization readiness: amounts are pesos and dates are Manila dates, whatever the
/// phone's own language or time zone.
void main() {
  test('amounts are Philippine pesos, as intl writes them', () {
    final peso = NumberFormat.currency(
      locale: 'en',
      symbol: '₱',
      decimalDigits: 2,
    );
    for (final centavos in [0, 5, 50000, 123456, 100000000]) {
      expect(formatPesos(centavos), peso.format(centavos / 100));
    }
    expect(formatPesos(51500), '₱515.00');
  });

  test('dates and times are read on a Manila clock', () async {
    await initializeDateFormatting('en');
    // 16:30 UTC on 2 December is 00:30 on 3 December in Manila.
    final instant = DateTime.utc(2026, 12, 2, 16, 30);
    expect(manilaDateKey(instant), '2026-12-03');
    expect(manilaTime(instant), '12:30 AM');
    expect(dateLabel(manilaDateKey(instant)), 'Thursday, December 3, 2026');
    expect(
      dateLabel(manilaDateKey(instant)),
      DateFormat('EEEE, MMMM d, y', 'en').format(DateTime.utc(2026, 12, 3)),
    );
    // The same instant from a phone set to another zone.
    expect(manilaDateKey(instant.toLocal()), '2026-12-03');
  });

  test('screens do not format dates or money on their own', () {
    // Formatting goes through formatPesos / manila_time.dart, so every
    // screen shows the same PH formats.
    final adHoc = RegExp(
      r'''DateFormat\(|NumberFormat|toStringAsFixed\(|\.toLocal\(\)|['"]₱''',
    );
    final hits = <String>[];
    final files = Directory('lib/features')
        .listSync(recursive: true)
        .whereType<File>()
        .where((f) => f.path.endsWith('.dart'))
        .where((f) => !f.path.endsWith('booking_format.dart'))
        .where((f) => !f.path.endsWith('manila_time.dart'));
    for (final file in files) {
      final lines = file.readAsLinesSync();
      for (var i = 0; i < lines.length; i++) {
        if (lines[i].trimLeft().startsWith('//')) continue;
        if (adHoc.hasMatch(lines[i])) hits.add('${file.path}:${i + 1}');
      }
    }
    expect(hits, isEmpty, reason: hits.join('\n'));
  });
}
