import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/shared/widgets/brand_logo.dart';

void main() {
  testWidgets('shows the bundled Bureau logo at the requested size', (
    tester,
  ) async {
    await tester.pumpWidget(
      const MaterialApp(
        home: Scaffold(body: Center(child: BrandLogo(size: 64))),
      ),
    );

    final image = tester.widget<Image>(find.byType(Image));
    expect(image.width, 64);
    expect(image.height, 64);
    expect(image.semanticLabel, 'Bureau of Quarantine logo');
  });
}
