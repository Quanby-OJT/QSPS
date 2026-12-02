import 'package:mobile/features/bookings/data/manila_time.dart';

/// Money is held in centavos. "₱1,234.00".
String formatPesos(int centavos) {
  final negative = centavos < 0;
  final absolute = centavos.abs();
  final pesos = (absolute ~/ 100).toString().replaceAllMapped(
    RegExp(r'\B(?=(\d{3})+(?!\d))'),
    (match) => ',',
  );
  final cents = (absolute % 100).toString().padLeft(2, '0');
  return '${negative ? '-' : ''}₱$pesos.$cents';
}

/// "Manila · Wednesday, December 2, 2026 · 8:00 AM – 10:00 AM" for a chosen or
/// booked slot.
String slotDetail(String locationName, DateTime startsAt, DateTime endsAt) {
  return '$locationName · ${dateLabel(manilaDateKey(startsAt))} '
      '· ${slotTimeRange(startsAt, endsAt)}';
}

/// "8:00 AM on Wednesday, December 2, 2026" for the payment deadline.
String deadlineLabel(DateTime instant) {
  return '${manilaTime(instant)} on ${dateLabel(manilaDateKey(instant))}';
}
