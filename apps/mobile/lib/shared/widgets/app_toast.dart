import 'package:flutter/material.dart';
import 'package:mobile/core/theme/app_colors.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/shared/utils/app_error_message.dart';

/// The kind of a toast; picks its colours, icon and how long it stays.
enum AppToastType { success, error, warning, info }

/// The app's one feedback API (RON-269). Do not call
/// `ScaffoldMessenger.showSnackBar` or add another toast package.
///
/// A toast is a floating Material snack bar, so it sits above the bottom
/// navigation bar and above the keyboard instead of covering them. Colours
/// come from [AppColors] status tokens. Success and info leave after
/// [shortDuration], warnings after [mediumDuration] and errors after the
/// longer [errorDuration]. Every toast has a close button and can be swiped
/// away; with a screen reader on, Flutter keeps it until it is dismissed.
///
/// Every method takes a nullable [BuildContext]. Pass the screen's context
/// when there is one; pass `null` after the screen has gone (for example
/// right after signing out), and the toast shows through [messengerKey],
/// which `App` hands to `MaterialApp.router`.
///
/// ```dart
/// AppToast.success(context, 'Your booking is confirmed.');
/// AppToast.errorFrom(context, error); // friendly text, never the exception
/// ```
class AppToast {
  AppToast._();

  /// The app-wide messenger. Wired into `MaterialApp.router` in `app.dart`.
  static final GlobalKey<ScaffoldMessengerState> messengerKey =
      GlobalKey<ScaffoldMessengerState>(debugLabel: 'AppToast');

  static const Duration shortDuration = Duration(seconds: 4);
  static const Duration mediumDuration = Duration(seconds: 6);
  static const Duration errorDuration = Duration(seconds: 10);

  /// Shows a toast. Replaces any toast already on screen.
  static void show(
    BuildContext? context, {
    required String message,
    String? title,
    AppToastType type = AppToastType.info,
    String? actionLabel,
    VoidCallback? onAction,
    Duration? duration,
  }) {
    final messenger =
        (context != null && context.mounted
            ? ScaffoldMessenger.maybeOf(context)
            : null) ??
        messengerKey.currentState;
    if (messenger == null) return;

    messenger
      ..hideCurrentSnackBar()
      ..showSnackBar(
        buildSnackBar(
          message: message,
          title: title,
          type: type,
          actionLabel: actionLabel,
          onAction: onAction,
          duration: duration,
        ),
      );
  }

  static void success(BuildContext? context, String message, {String? title}) =>
      show(context, message: message, title: title, type: AppToastType.success);

  static void info(BuildContext? context, String message, {String? title}) =>
      show(context, message: message, title: title, type: AppToastType.info);

  static void warning(BuildContext? context, String message, {String? title}) =>
      show(context, message: message, title: title, type: AppToastType.warning);

  /// An error with a message the caller already made friendly.
  static void error(
    BuildContext? context,
    String message, {
    String? title,
    String? actionLabel,
    VoidCallback? onAction,
  }) => show(
    context,
    message: message,
    title: title,
    type: AppToastType.error,
    actionLabel: actionLabel,
    onAction: onAction,
  );

  /// An error from an exception: the text comes from [appErrorMessage], so
  /// the raw exception is never shown.
  static void errorFrom(
    BuildContext? context,
    Object? error, {
    String? title,
    String? actionLabel,
    VoidCallback? onAction,
  }) => AppToast.error(
    context,
    appErrorMessage(error),
    title: title,
    actionLabel: actionLabel,
    onAction: onAction,
  );

  /// Removes the toast on screen, if any.
  static void hide([BuildContext? context]) {
    final messenger =
        (context != null ? ScaffoldMessenger.maybeOf(context) : null) ??
        messengerKey.currentState;
    messenger?.hideCurrentSnackBar();
  }

  /// How long a toast of [type] stays.
  static Duration durationFor(AppToastType type) => switch (type) {
    AppToastType.success || AppToastType.info => shortDuration,
    AppToastType.warning => mediumDuration,
    AppToastType.error => errorDuration,
  };

  /// The snack bar a toast is drawn with. Public for tests only.
  ///
  /// The snack bar itself is see-through; [AppToastContent] draws the card,
  /// so its colours resolve against the theme where it is shown (the
  /// app-wide messenger sits above `MaterialApp`'s theme).
  @visibleForTesting
  static SnackBar buildSnackBar({
    required String message,
    String? title,
    AppToastType type = AppToastType.info,
    String? actionLabel,
    VoidCallback? onAction,
    Duration? duration,
  }) {
    return SnackBar(
      key: ValueKey('app-toast-${type.name}'),
      behavior: SnackBarBehavior.floating,
      backgroundColor: Colors.transparent,
      elevation: 0,
      padding: EdgeInsets.zero,
      duration: duration ?? durationFor(type),
      persist: false,
      dismissDirection: DismissDirection.horizontal,
      content: AppToastContent(
        type: type,
        title: title,
        message: message,
        actionLabel: actionLabel,
        onAction: onAction,
      ),
    );
  }

  /// The status tone a toast of [type] is coloured with.
  static StatusTone toneFor(AppToastType type) => _tone(type);

  static StatusTone _tone(AppToastType type) => switch (type) {
    AppToastType.success => StatusTone.good,
    AppToastType.error => StatusTone.bad,
    AppToastType.warning => StatusTone.waiting,
    AppToastType.info => StatusTone.info,
  };
}

/// The toast card: icon, optional bold title, message, optional action and
/// a close button, in the status colours of its [type].
class AppToastContent extends StatelessWidget {
  const AppToastContent({
    super.key,
    required this.type,
    required this.message,
    this.title,
    this.actionLabel,
    this.onAction,
  });

  final AppToastType type;
  final String? title;
  final String message;
  final String? actionLabel;
  final VoidCallback? onAction;

  static IconData iconFor(AppToastType type) => switch (type) {
    AppToastType.success => Icons.check_circle_outline,
    AppToastType.error => Icons.error_outline,
    AppToastType.warning => Icons.warning_amber_outlined,
    AppToastType.info => Icons.info_outline,
  };

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final textTheme = theme.textTheme;
    final colors = AppColors.of(context).tone(AppToast.toneFor(type));
    final foreground = colors.foreground;
    void dismiss() => ScaffoldMessenger.maybeOf(context)?.hideCurrentSnackBar();

    return Material(
      color: colors.background,
      elevation: 2,
      shadowColor: theme.colorScheme.shadow,
      shape: RoundedRectangleBorder(
        borderRadius: AppRadii.mediumRadius,
        side: BorderSide(color: colors.solid.withValues(alpha: 0.4)),
      ),
      child: Padding(
        padding: const EdgeInsets.fromLTRB(
          AppSpacing.s16,
          AppSpacing.s12,
          AppSpacing.s4,
          AppSpacing.s12,
        ),
        child: Semantics(
          liveRegion: true,
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Padding(
                padding: const EdgeInsets.only(top: AppSpacing.s2),
                child: Icon(
                  iconFor(type),
                  color: foreground,
                  size: AppSizes.iconMedium,
                ),
              ),
              const SizedBox(width: AppSpacing.s12),
              Expanded(
                child: Padding(
                  padding: const EdgeInsets.only(top: AppSpacing.s4),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      if (title != null && title!.isNotEmpty)
                        Text(
                          title!,
                          style: textTheme.titleSmall?.copyWith(
                            color: foreground,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                      Text(
                        message,
                        style: textTheme.bodyMedium?.copyWith(
                          color: foreground,
                        ),
                      ),
                      if (actionLabel != null && onAction != null)
                        Align(
                          alignment: Alignment.centerLeft,
                          child: TextButton(
                            style: TextButton.styleFrom(
                              foregroundColor: foreground,
                              padding: EdgeInsets.zero,
                              textStyle: textTheme.labelLarge?.copyWith(
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                            onPressed: () {
                              dismiss();
                              onAction!();
                            },
                            child: Text(actionLabel!),
                          ),
                        ),
                    ],
                  ),
                ),
              ),
              IconButton(
                tooltip: 'Dismiss',
                onPressed: dismiss,
                icon: Icon(Icons.close, color: foreground),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
