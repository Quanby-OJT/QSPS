import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/network/network_status.dart';
import 'package:mobile/core/theme/app_colors.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/shared/widgets/app_text.dart';
import 'package:mobile/shared/widgets/app_toast.dart';

/// Puts the offline banner above every screen while the app is offline
/// ([isOfflineProvider]). Used once, in `MaterialApp.router`'s `builder`,
/// inside [DemoModeFrame] so the two banners stack: demo on top, offline below.
///
/// Like the demo banner, it takes the status-bar inset itself when it is the
/// top one, and the screen below is laid out from the banner's bottom edge.
class OfflineFrame extends ConsumerWidget {
  const OfflineFrame({super.key, required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final offline = ref.watch(isOfflineProvider);

    // The same shape online and offline, so going offline never rebuilds the
    // navigator below (the client keeps their place in the app).
    return Column(
      children: [
        if (offline) const OfflineBanner() else const SizedBox.shrink(),
        Expanded(
          child: MediaQuery.removePadding(
            context: context,
            removeTop: offline,
            // Its own semantics container: a route below blocks the
            // semantics of whatever was painted before it in the same
            // container, which would hide this banner and the demo banner
            // from screen readers.
            child: Semantics(container: true, child: child),
          ),
        ),
      ],
    );
  }
}

/// A slim neutral strip: "You're offline. Showing what was saved on this
/// phone." Read out once when it appears (live region).
class OfflineBanner extends StatelessWidget {
  const OfflineBanner({super.key});

  @override
  Widget build(BuildContext context) {
    final colors = AppColors.of(context);
    final theme = Theme.of(context);
    final topInset = MediaQuery.paddingOf(context).top;
    final text = context.l10n.offlineBanner;

    return Semantics(
      container: true,
      liveRegion: true,
      label: text,
      excludeSemantics: true,
      child: Material(
        key: const ValueKey('offline-banner'),
        color: colors.neutralContainer,
        child: Padding(
          padding: EdgeInsets.fromLTRB(
            AppSpacing.s16,
            topInset + AppSpacing.s4,
            AppSpacing.s16,
            AppSpacing.s4,
          ),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Icon(
                Icons.cloud_off_outlined,
                size: AppSizes.iconSmall,
                color: colors.onNeutralContainer,
              ),
              const SizedBox(width: AppSpacing.s8),
              Flexible(
                child: Text(
                  text,
                  textAlign: TextAlign.center,
                  style: theme.textTheme.labelMedium?.copyWith(
                    color: colors.onNeutralContainer,
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// A one-line note under an action that needs a connection, shown only while
/// the app is offline (or when [show] says so, e.g. on a saved copy). Pair it
/// with the action's `onPressed: offline ? null : ...`.
class OfflineActionNote extends ConsumerWidget {
  const OfflineActionNote({super.key, this.show = false, this.message});

  /// Shows the note even while online (the screen is a saved copy).
  final bool show;

  /// Replaces the default "You're offline..." line.
  final String? message;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    if (!show && !ref.watch(isOfflineProvider)) return const SizedBox.shrink();
    final theme = Theme.of(context);
    return Padding(
      key: const ValueKey('offline-action-note'),
      padding: const EdgeInsets.only(top: AppSpacing.s8),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          ExcludeSemantics(
            child: Icon(
              Icons.cloud_off_outlined,
              size: AppSizes.iconSmall,
              color: theme.colorScheme.onSurfaceVariant,
            ),
          ),
          const SizedBox(width: AppSpacing.s8),
          Expanded(
            child: Text(
              message ?? context.l10n.offlineActionNote,
              style: theme.textTheme.bodySmall?.copyWith(
                color: theme.colorScheme.onSurfaceVariant,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// For an action that opens a write flow (book, pay, reschedule): when the
/// app is offline, says why it cannot start and returns false; otherwise
/// returns true. Needs a [ProviderScope] above [context]; without one (a bare
/// widget test) it lets the action go ahead.
bool ensureOnline(BuildContext context) {
  final ProviderContainer container;
  try {
    container = ProviderScope.containerOf(context, listen: false);
  } catch (_) {
    return true;
  }
  if (!container.read(isOfflineProvider)) return true;
  AppToast.show(
    context,
    title: context.l10n.offlineToastTitle,
    message: context.l10n.offlineActionNote,
    type: AppToastType.warning,
  );
  return false;
}
