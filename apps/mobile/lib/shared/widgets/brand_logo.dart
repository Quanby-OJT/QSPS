import 'package:flutter/material.dart';

/// The Bureau of Quarantine logo, shown on the startup and sign-in screens.
///
/// The image is bundled with the app (assets/brand/boq.png, the same logo the
/// web app uses), so it shows even before the first request to the server.
class BrandLogo extends StatelessWidget {
  const BrandLogo({super.key, this.size = 88});

  final double size;

  @override
  Widget build(BuildContext context) {
    return Image.asset(
      'assets/brand/boq.png',
      width: size,
      height: size,
      fit: BoxFit.contain,
      semanticLabel: 'Bureau of Quarantine logo',
    );
  }
}
