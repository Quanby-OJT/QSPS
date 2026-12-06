import 'package:flutter/material.dart';
import 'package:mobile/core/theme/app_styles.dart';

/// The app's one dialog style. Do not build an `AlertDialog`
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

  /// Asks a yes/no question with an optional free-text note (RON-299: the
  /// reason for a refund). Resolves to the trimmed note, empty when none was
  /// typed, only when the confirm button is tapped; null otherwise.
  static Future<String?> confirmWithNote(
    BuildContext context, {
    required String title,
    required String message,
    required String noteLabel,
    String confirmLabel = 'Confirm',
    String cancelLabel = 'Cancel',
    bool destructive = false,
    IconData? icon,
    int noteMaxLength = 1000,
    Key? noteFieldKey,
  }) {
    return showDialog<String>(
      context: context,
      builder: (dialogContext) => _NoteDialog(
        title: title,
        message: message,
        noteLabel: noteLabel,
        confirmLabel: confirmLabel,
        cancelLabel: cancelLabel,
        destructive: destructive,
        icon: icon,
        noteMaxLength: noteMaxLength,
        noteFieldKey: noteFieldKey,
      ),
    );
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

class _NoteDialog extends StatefulWidget {
  const _NoteDialog({
    required this.title,
    required this.message,
    required this.noteLabel,
    required this.confirmLabel,
    required this.cancelLabel,
    required this.destructive,
    required this.icon,
    required this.noteMaxLength,
    required this.noteFieldKey,
  });

  final String title;
  final String message;
  final String noteLabel;
  final String confirmLabel;
  final String cancelLabel;
  final bool destructive;
  final IconData? icon;
  final int noteMaxLength;
  final Key? noteFieldKey;

  @override
  State<_NoteDialog> createState() => _NoteDialogState();
}

class _NoteDialogState extends State<_NoteDialog> {
  final _note = TextEditingController();

  @override
  void dispose() {
    _note.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AppDialogView(
      title: widget.title,
      icon: widget.icon,
      content: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(widget.message),
            const SizedBox(height: AppSpacing.s12),
            TextField(
              key: widget.noteFieldKey,
              controller: _note,
              maxLength: widget.noteMaxLength,
              minLines: 1,
              maxLines: 3,
              decoration: InputDecoration(labelText: widget.noteLabel),
            ),
          ],
        ),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.of(context).pop(),
          child: Text(widget.cancelLabel),
        ),
        _ConfirmButton(
          label: widget.confirmLabel,
          destructive: widget.destructive,
          onPressed: () => Navigator.of(context).pop(_note.text.trim()),
        ),
      ],
    );
  }
}
