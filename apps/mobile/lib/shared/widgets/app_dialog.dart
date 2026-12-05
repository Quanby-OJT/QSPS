import 'package:flutter/material.dart';
import 'package:mobile/core/theme/app_styles.dart';

/// The app's one dialog style (RON-269 AC4). Do not build an `AlertDialog`
/// by hand; use [AppDialog.confirm] for a yes/no question and
/// [AppDialog.info] for something to read.
///
/// ```dart
/// final ok = await AppDialog.confirm(
///   context,
///   title: 'Sign out?',
///   message: 'You will need your password to sign in again.',
///   confirmLabel: 'Sign out',
///   destructive: true,
/// );
/// if (ok) ...
/// ```
class AppDialog {
  AppDialog._();

  /// Asks a yes/no question. Resolves `true` only when the confirm button is
  /// tapped; Cancel, the back button and tapping outside all give `false`.
  ///
  /// [destructive] colours the confirm button red, for actions that delete,
  /// cancel or sign out.
  static Future<bool> confirm(
    BuildContext context, {
    required String title,
    required String message,
    String confirmLabel = 'Confirm',
    String cancelLabel = 'Cancel',
    bool destructive = false,
    IconData? icon,
  }) async {
    final result = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AppDialogView(
        title: title,
        icon: icon,
        content: Text(message),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(false),
            child: Text(cancelLabel),
          ),
          _ConfirmButton(
            label: confirmLabel,
            destructive: destructive,
            onPressed: () => Navigator.of(dialogContext).pop(true),
          ),
        ],
      ),
    );
    return result ?? false;
  }

  /// Shows something to read with a single close button. [content] may be
  /// a long text; it scrolls.
  static Future<void> info(
    BuildContext context, {
    required String title,
    String? message,
    Widget? content,
    String closeLabel = 'Close',
    IconData? icon,
  }) {
    assert(message != null || content != null, 'message or content');
    return showDialog<void>(
      context: context,
      builder: (dialogContext) => AppDialogView(
        title: title,
        icon: icon,
        content: SingleChildScrollView(child: content ?? Text(message!)),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(),
            child: Text(closeLabel),
          ),
        ],
      ),
    );
  }
}

/// The shared dialog layout. Public so the design-system gallery and tests
/// can draw it without opening a route.
class AppDialogView extends StatelessWidget {
  const AppDialogView({
    super.key,
    required this.title,
    required this.content,
    required this.actions,
    this.icon,
  });

  final String title;
  final Widget content;
  final List<Widget> actions;
  final IconData? icon;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return AlertDialog(
      icon: icon == null ? null : Icon(icon, color: theme.colorScheme.primary),
      title: Text(title),
      titleTextStyle: theme.textTheme.titleLarge?.copyWith(
        color: theme.colorScheme.onSurface,
        fontWeight: FontWeight.w700,
      ),
      contentTextStyle: theme.textTheme.bodyMedium?.copyWith(
        color: theme.colorScheme.onSurfaceVariant,
      ),
      content: content,
      shape: RoundedRectangleBorder(borderRadius: AppRadii.largeRadius),
      actionsPadding: const EdgeInsets.fromLTRB(
        AppSpacing.s16,
        0,
        AppSpacing.s16,
        AppSpacing.s16,
      ),
      actions: actions,
    );
  }
}

class _ConfirmButton extends StatelessWidget {
  const _ConfirmButton({
    required this.label,
    required this.destructive,
    required this.onPressed,
  });

  final String label;
  final bool destructive;
  final VoidCallback onPressed;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return FilledButton(
      style: destructive
          ? FilledButton.styleFrom(
              backgroundColor: scheme.error,
              foregroundColor: scheme.onError,
            )
          : null,
      onPressed: onPressed,
      child: Text(label),
    );
  }
}
