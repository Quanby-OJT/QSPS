/// Dates and times the way the Bureau reads them: on a Manila clock.
///
/// Slots are stored in UTC and shown in Philippine time, whatever timezone the
/// phone is set to. Manila is UTC+8 all year round (no daylight saving), so a
/// fixed offset is exact. Months are written "YYYY-MM" and dates "YYYY-MM-DD",
/// both as read on a Manila calendar, the same as on the web.
const Duration kManilaOffset = Duration(hours: 8);

const List<String> _monthNames = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const List<String> _weekdayNames = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
];

String _two(int value) => value.toString().padLeft(2, '0');

/// The instant moved onto the Manila clock. Read its fields as Manila time.
DateTime _onManilaClock(DateTime instant) => instant.toUtc().add(kManilaOffset);

/// The Manila calendar date an instant falls on, "YYYY-MM-DD".
String manilaDateKey(DateTime instant) {
  final manila = _onManilaClock(instant);
  return '${manila.year.toString().padLeft(4, '0')}-'
      '${_two(manila.month)}-${_two(manila.day)}';
}

/// The Manila month an instant falls in, "YYYY-MM".
String manilaMonthOf(DateTime instant) =>
    manilaDateKey(instant).substring(0, 7);

/// The Manila time of day of an instant, for example "8:00 AM".
String manilaTime(DateTime instant) {
  final manila = _onManilaClock(instant);
  final hour = manila.hour % 12 == 0 ? 12 : manila.hour % 12;
  final suffix = manila.hour < 12 ? 'AM' : 'PM';
  return '$hour:${_two(manila.minute)} $suffix';
}

/// A slot's time window, for example "8:00 AM – 10:00 AM".
String slotTimeRange(DateTime startsAt, DateTime endsAt) =>
    '${manilaTime(startsAt)} – ${manilaTime(endsAt)}';

/// The month `delta` months after (or before, when negative) [month].
String shiftMonth(String month, int delta) {
  final parts = month.split('-');
  final year = int.parse(parts[0]);
  final monthNumber = int.parse(parts[1]);
  // DateTime rolls a month past 12 (or before 1) into the neighbouring year.
  final shifted = DateTime.utc(year, monthNumber + delta, 1);
  return '${shifted.year.toString().padLeft(4, '0')}-${_two(shifted.month)}';
}

/// A month's display name, for example "December 2026".
String monthLabel(String month) {
  final parts = month.split('-');
  return '${_monthNames[int.parse(parts[1]) - 1]} ${int.parse(parts[0])}';
}

/// A date's display name, for example "Wednesday, December 2, 2026".
String dateLabel(String date) {
  final parts = date.split('-');
  final year = int.parse(parts[0]);
  final month = int.parse(parts[1]);
  final day = int.parse(parts[2]);
  final weekday = _weekdayNames[DateTime.utc(year, month, day).weekday - 1];
  return '$weekday, ${_monthNames[month - 1]} $day, $year';
}
