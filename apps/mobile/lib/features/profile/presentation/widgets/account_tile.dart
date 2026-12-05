import 'package:flutter/material.dart';

/// A [ListTile] for a row inside a `SettingsGroup` card.
///
/// The card paints its own background, so the tile gets a see-through
/// [Material] of its own to draw the tap ripple on; without it the ripple is
/// hidden behind the card.
class AccountTile extends StatelessWidget {
  const AccountTile({
    super.key,
    required this.leading,
    required this.title,
    this.subtitle,
    this.trailing,
    this.onTap,
    this.enabled = true,
  });

  final Widget leading;
  final Widget title;
  final Widget? subtitle;
  final Widget? trailing;
  final VoidCallback? onTap;
  final bool enabled;

  @override
  Widget build(BuildContext context) {
    return Material(
      type: MaterialType.transparency,
      child: ListTile(
        enabled: enabled,
        leading: leading,
        title: title,
        subtitle: subtitle,
        trailing: trailing,
        onTap: onTap,
      ),
    );
  }
}
