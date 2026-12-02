import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/constants/firebase_constants.dart';

void main() {
  test('push is on only when all four Firebase values are given', () {
    expect(
      FirebaseConstants.resolveEnabled(
        apiKey: 'key',
        appId: 'app',
        messagingSenderId: '123',
        projectId: 'qsps-test',
      ),
      isTrue,
    );
    expect(
      FirebaseConstants.resolveEnabled(
        apiKey: 'key',
        appId: '',
        messagingSenderId: '123',
        projectId: 'qsps-test',
      ),
      isFalse,
    );
  });

  test('a plain test build has push off', () {
    expect(FirebaseConstants.isEnabled, isFalse);
  });
}
