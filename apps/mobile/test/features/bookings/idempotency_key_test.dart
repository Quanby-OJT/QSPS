import 'dart:math';

import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/bookings/data/idempotency_key.dart';

void main() {
  test('a key is a version 4 UUID', () {
    final key = newIdempotencyKey();
    expect(
      key,
      matches(
        RegExp(
          r'^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}'
          r'-[0-9a-f]{12}$',
        ),
      ),
    );
  });

  test('a key passes the server rule: 8 to 128 characters of _ : . - and '
      'letters or digits', () {
    final key = newIdempotencyKey();
    expect(key.length, inInclusiveRange(8, 128));
    expect(RegExp(r'^[A-Za-z0-9_:.-]+$').hasMatch(key), isTrue);
  });

  test('keys do not repeat', () {
    final keys = {for (var i = 0; i < 200; i++) newIdempotencyKey()};
    expect(keys.length, 200);
  });

  test('the same random source gives the same key', () {
    expect(newIdempotencyKey(Random(7)), newIdempotencyKey(Random(7)));
  });
}
