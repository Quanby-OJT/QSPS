import 'dart:math';

/// A fresh `Idempotency-Key` for one attempt to book or reschedule.
///
/// A random version 4 UUID, the same as the web sends. The server accepts 8 to
/// 128 characters of letters, digits and `_ : . -`, and it remembers the answer
/// to a key for 24 hours: a retry that carries the same key gets the first
/// answer back instead of booking a second time.
String newIdempotencyKey([Random? random]) {
  final source = random ?? Random.secure();
  final bytes = List<int>.generate(16, (_) => source.nextInt(256));
  // Version 4, variant 10xx.
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;

  String hex(int from, int to) => bytes
      .sublist(from, to)
      .map((byte) => byte.toRadixString(16).padLeft(2, '0'))
      .join();

  return '${hex(0, 4)}-${hex(4, 6)}-${hex(6, 8)}-${hex(8, 10)}-${hex(10, 16)}';
}
