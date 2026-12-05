import 'package:flutter/material.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/shared/widgets/brand_logo.dart';

/// Shown only while the launch's first session check runs.
///
/// Without it the router had to pick a screen before it knew who was signed
/// in, so it showed /login and then jumped to Home for a signed-in user.
///
/// it continues the native splash. Same background (the scaffold
/// colour, which the splash uses too), same centred BOQ logo, so cold start
/// reads as one screen with no white flash. A slim bar under the logo says
/// the app is working; no text, because there is nothing for the user to do.
class StartupScreen extends StatelessWidget {
  const StartupScreen({super.key});

  /// The logo size, close to the native splash logo.
  static const double logoSize = 120;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;

    return Scaffold(
      body: Center(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const BrandLogo(size: logoSize),
            const SizedBox(height: AppSpacing.s32),
            SizedBox(
              width: logoSize * 0.6,
              child: ClipRRect(
                borderRadius: AppRadii.pillRadius,
                child: LinearProgressIndicator(
                  minHeight: 3,
                  semanticsLabel: 'Loading',
                  color: scheme.primary,
                  backgroundColor: scheme.primaryContainer,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
