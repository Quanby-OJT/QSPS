import 'package:flutter/material.dart';
import 'package:mobile/core/theme/app_colors.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/shared/widgets/status_chip.dart';

/// The words read out with the Demo marker.
const String kDemoMarkerSemantics = 'Demo payment. No real money is moved.';

/// "Demo": marks a channel, payment or receipt served by a simulator, so
/// nobody mistakes it for real money. Shown only when the server says
/// `isSimulated`.
class DemoMarker extends StatelessWidget {
  const DemoMarker({super.key});

  @override
  Widget build(BuildContext context) {
    return Semantics(
      label: kDemoMarkerSemantics,
      excludeSemantics: true,
      child: const StatusChip(
        label: 'Demo',
        tone: StatusTone.info,
        icon: Icons.science_outlined,
      ),
    );
  }
}

/// The icon for a payment brand key from the server. Unknown or missing
/// brands get a generic payment icon.
IconData brandIcon(String? brand) => switch (brand) {
  'gcash' || 'maya' => Icons.account_balance_wallet_outlined,
  'card' => Icons.credit_card,
  'linkbiz' => Icons.account_balance_outlined,
  _ => Icons.payments_outlined,
};

/// The brand colour hint (`#rrggbb`) as a colour, or null when it is missing
/// or not in that form. Server data, not a design token: it is only ever
/// drawn as a thin accent ring, never behind text.
Color? brandAccent(String? hint) {
  if (hint == null) return null;
  final match = RegExp(r'^#([0-9a-fA-F]{6})$').firstMatch(hint.trim());
  if (match == null) return null;
  // Fully opaque: the alpha byte is FF.
  return Color(int.parse('FF${match.group(1)!}', radix: 16));
}

/// A round brand mark: the brand's icon on a neutral disc, ringed in the
/// brand colour when the server gives one.
class ChannelBrandMark extends StatelessWidget {
  const ChannelBrandMark({super.key, this.brand, this.colorHint});

  final String? brand;
  final String? colorHint;

  @override
  Widget build(BuildContext context) {
    final colors = AppColors.of(context);
    final accent = brandAccent(colorHint);
    return ExcludeSemantics(
      child: Container(
        width: AppSizes.minTapTarget,
        height: AppSizes.minTapTarget,
        decoration: BoxDecoration(
          shape: BoxShape.circle,
          color: colors.neutralContainer,
          border: Border.all(
            color: accent ?? colors.neutralContainer,
            width: AppSpacing.s4 - 1,
          ),
        ),
        child: Icon(
          brandIcon(brand),
          size: AppSizes.iconMedium,
          color: colors.onNeutralContainer,
        ),
      ),
    );
  }
}
