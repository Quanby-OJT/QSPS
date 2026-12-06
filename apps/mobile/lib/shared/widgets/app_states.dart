import 'package:flutter/material.dart';
import 'package:mobile/core/theme/app_colors.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/shared/layout/app_layout.dart';
import 'package:mobile/shared/widgets/app_button.dart';

/// Loading, empty, error and pull-to-refresh building blocks.
///
/// Every data screen handles its four states the same way:
///
/// | State   | Widget                                              |
/// | ------- | --------------------------------------------------- |
/// | loading | [AppSkeleton] shapes laid out like the final screen |
/// | empty   | [EmptyState] with an icon, a line and an action     |
/// | error   | [ErrorState] with a specific message and Try again  |
/// | refresh | [AppRefreshList] (pull down to reload)              |
///
/// Never show a bare full-screen spinner for list or detail data.

/// A grey placeholder block that gently pulses while data loads.
///
/// Build a skeleton from these blocks in the same layout as the loaded
/// screen (see [SkeletonCard] and [AppSkeletonList]) so nothing jumps when
/// the data arrives. Colours come from [AppColors.skeletonBase] /
/// [AppColors.skeletonHighlight]. With "remove animations" turned on, the
/// block stays still.
class AppSkeleton extends StatefulWidget {
  const AppSkeleton({
    super.key,
    this.width,
    this.height = 14,
    this.borderRadius,
  }) : _circle = false;

  /// A round placeholder, e.g. for an avatar or an icon.
  const AppSkeleton.circle({super.key, required double size})
    : width = size,
      height = size,
      borderRadius = null,
      _circle = true;

  /// Null fills the available width.
  final double? width;
  final double height;
  final BorderRadius? borderRadius;
  final bool _circle;

  @override
  State<AppSkeleton> createState() => _AppSkeletonState();
}

class _AppSkeletonState extends State<AppSkeleton>
    with SingleTickerProviderStateMixin {
  late final AnimationController _controller = AnimationController(
    vsync: this,
    duration: AppMotion.skeletonPulse,
  );

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final still = MediaQuery.maybeDisableAnimationsOf(context) ?? false;
    if (still) {
      _controller.stop();
    } else if (!_controller.isAnimating) {
      _controller.repeat(reverse: true);
    }
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final colors = AppColors.of(context);
    return ExcludeSemantics(
      child: AnimatedBuilder(
        animation: _controller,
        builder: (context, _) => Container(
          width: widget.width,
          height: widget.height,
          decoration: BoxDecoration(
            color: Color.lerp(
              colors.skeletonBase,
              colors.skeletonHighlight,
              Curves.easeInOut.transform(_controller.value),
            ),
            shape: widget._circle ? BoxShape.circle : BoxShape.rectangle,
            borderRadius: widget._circle
                ? null
                : (widget.borderRadius ?? AppRadii.smallRadius),
          ),
        ),
      ),
    );
  }
}

/// A skeleton of the app's usual list card: a bold first line with an
/// optional status chip on the right, then [lines] shorter lines.
///
/// Matches the rows on Transactions, Documents and similar lists.
class SkeletonCard extends StatelessWidget {
  const SkeletonCard({super.key, this.lines = 3, this.showChip = true});

  final int lines;
  final bool showChip;

  @override
  Widget build(BuildContext context) {
    return SkeletonCardFrame(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              const Expanded(
                child: FractionallySizedBox(
                  alignment: Alignment.centerLeft,
                  widthFactor: 0.6,
                  child: AppSkeleton(height: 18),
                ),
              ),
              if (showChip) ...[
                const SizedBox(width: AppSpacing.s8),
                AppSkeleton(
                  width: 72,
                  height: 22,
                  borderRadius: AppRadii.pillRadius,
                ),
              ],
            ],
          ),
          for (var i = 0; i < lines; i++) ...[
            const SizedBox(height: AppSpacing.s8),
            FractionallySizedBox(
              alignment: Alignment.centerLeft,
              widthFactor: i.isEven ? 0.85 : 0.5,
              child: const AppSkeleton(),
            ),
          ],
        ],
      ),
    );
  }
}

/// The surface of an `AppCard`, for skeletons of custom cards.
class SkeletonCardFrame extends StatelessWidget {
  const SkeletonCardFrame({super.key, required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Container(
      padding: const EdgeInsets.all(AppSpacing.s16),
      decoration: BoxDecoration(
        color: theme.colorScheme.surfaceContainerLow,
        borderRadius: AppRadii.mediumRadius,
        border: Border.all(
          color: theme.colorScheme.outlineVariant.withValues(alpha: 0.5),
          width: 0.5,
        ),
      ),
      child: child,
    );
  }
}

/// A skeleton of a document page (certificate, e-Receipt PDF): a page with
/// a heading, a block of text lines and a signature line.
class SkeletonDocumentPage extends StatelessWidget {
  const SkeletonDocumentPage({super.key, required this.semanticLabel});

  final String semanticLabel;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Semantics(
      label: semanticLabel,
      liveRegion: true,
      container: true,
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: AppSpacing.s24),
        child: Center(
          child: AspectRatio(
            aspectRatio: 1 / 1.414, // A4
            child: Container(
              padding: const EdgeInsets.all(AppSpacing.s24),
              decoration: BoxDecoration(
                color: theme.colorScheme.surfaceContainerLow,
                borderRadius: AppRadii.smallRadius,
                border: Border.all(color: theme.colorScheme.outlineVariant),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  const Center(child: AppSkeleton.circle(size: 40)),
                  const SizedBox(height: AppSpacing.s16),
                  const FractionallySizedBox(
                    widthFactor: 0.7,
                    child: AppSkeleton(height: 18),
                  ),
                  const SizedBox(height: AppSpacing.s24),
                  for (var i = 0; i < 6; i++) ...[
                    FractionallySizedBox(
                      alignment: Alignment.centerLeft,
                      widthFactor: i == 5 ? 0.6 : 1,
                      child: const AppSkeleton(height: 10),
                    ),
                    const SizedBox(height: AppSpacing.s8),
                  ],
                  const Spacer(),
                  const Align(
                    alignment: Alignment.centerRight,
                    child: AppSkeleton(width: 120, height: 10),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// A list of [itemCount] skeleton rows, announced to screen readers as
/// [semanticLabel] (e.g. "Loading your bookings").
///
/// Pass [itemBuilder] for a custom row; by default each row is a
/// [SkeletonCard]. [header] is drawn above the rows (e.g. a skeleton of a
/// summary card).
class AppSkeletonList extends StatelessWidget {
  const AppSkeletonList({
    super.key,
    required this.semanticLabel,
    this.itemCount = 4,
    this.itemBuilder,
    this.header,
    this.padding = const EdgeInsets.all(AppSpacing.s24),
    this.shrinkWrap = false,
  });

  final String semanticLabel;
  final int itemCount;
  final IndexedWidgetBuilder? itemBuilder;
  final Widget? header;
  final EdgeInsetsGeometry padding;

  /// True when the list sits inside another scroll view (a wizard step).
  final bool shrinkWrap;

  @override
  Widget build(BuildContext context) {
    final children = [
      if (header != null) ...[header!, const SizedBox(height: AppSpacing.s16)],
      for (var i = 0; i < itemCount; i++)
        Padding(
          padding: const EdgeInsets.only(bottom: AppSpacing.s12),
          child: itemBuilder?.call(context, i) ?? const SkeletonCard(),
        ),
    ];
    return Semantics(
      label: semanticLabel,
      liveRegion: true,
      container: true,
      child: shrinkWrap
          ? Padding(
              padding: padding,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: children,
              ),
            )
          : ListView(
              padding: padding,
              physics: const NeverScrollableScrollPhysics(),
              children: children,
            ),
    );
  }
}

/// Nothing to show yet: an icon, a title, a line of help and one action.
///
/// Every list needs one, with an action that moves the user forward
/// (e.g. "Book a service") or lets them check again.
class EmptyState extends StatelessWidget {
  const EmptyState({
    super.key,
    required this.icon,
    required this.title,
    required this.message,
    this.actionLabel,
    this.onAction,
    this.secondaryActionLabel,
    this.onSecondaryAction,
  });

  final IconData icon;
  final String title;
  final String message;
  final String? actionLabel;
  final VoidCallback? onAction;
  final String? secondaryActionLabel;
  final VoidCallback? onSecondaryAction;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: AppSpacing.s32),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Container(
            padding: const EdgeInsets.all(AppSpacing.s16),
            decoration: BoxDecoration(
              color: theme.colorScheme.primaryContainer.withValues(alpha: 0.5),
              shape: BoxShape.circle,
            ),
            child: Icon(
              icon,
              size: AppSizes.iconLarge - 8,
              color: theme.colorScheme.primary,
            ),
          ),
          const SizedBox(height: AppSpacing.s16),
          Text(
            title,
            textAlign: TextAlign.center,
            style: theme.textTheme.titleMedium?.copyWith(
              fontWeight: FontWeight.w700,
            ),
          ),
          const SizedBox(height: AppSpacing.s8),
          Text(
            message,
            textAlign: TextAlign.center,
            style: theme.textTheme.bodyMedium?.copyWith(
              color: theme.colorScheme.onSurfaceVariant,
            ),
          ),
          if (actionLabel != null && onAction != null) ...[
            const SizedBox(height: AppSpacing.s20),
            AppButton(onPressed: onAction, child: Text(actionLabel!)),
          ],
          if (secondaryActionLabel != null && onSecondaryAction != null) ...[
            const SizedBox(height: AppSpacing.s4),
            AppTextButton(
              onPressed: onSecondaryAction,
              child: Text(secondaryActionLabel!),
            ),
          ],
        ],
      ),
    );
  }
}

/// A load failed: a specific [message] and a Try again button that works.
///
/// Get [message] from the feature's failure or from `appErrorMessage(error)`;
/// never show the exception itself. [compact] draws a one-line version for
/// use inside a card (e.g. the Home tab's unpaid booking).
class ErrorState extends StatelessWidget {
  const ErrorState({
    super.key,
    required this.message,
    required this.onRetry,
    this.title = defaultTitle,
    this.retryLabel = 'Try again',
    this.compact = false,
  });

  static const defaultTitle = 'Something went wrong while loading.';

  final String title;
  final String message;
  final VoidCallback onRetry;
  final String retryLabel;
  final bool compact;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final tone = AppColors.of(context).tone(StatusTone.bad);

    if (compact) {
      return Semantics(
        liveRegion: true,
        child: Container(
          padding: const EdgeInsets.only(
            left: AppSpacing.s12,
            top: AppSpacing.s4,
            bottom: AppSpacing.s4,
          ),
          decoration: BoxDecoration(
            color: tone.background,
            borderRadius: AppRadii.mediumRadius,
          ),
          child: Row(
            children: [
              Icon(
                Icons.error_outline,
                color: tone.foreground,
                size: AppSizes.iconSmall + 2,
              ),
              const SizedBox(width: AppSpacing.s8),
              Expanded(
                child: Text(
                  message,
                  style: theme.textTheme.bodySmall?.copyWith(
                    color: tone.foreground,
                  ),
                ),
              ),
              TextButton(
                style: TextButton.styleFrom(foregroundColor: tone.foreground),
                onPressed: onRetry,
                child: Text(retryLabel),
              ),
            ],
          ),
        ),
      );
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Semantics(
          liveRegion: true,
          child: Container(
            padding: const EdgeInsets.all(AppSpacing.s16),
            decoration: BoxDecoration(
              color: tone.background,
              borderRadius: AppRadii.mediumRadius,
              border: Border.all(color: tone.solid.withValues(alpha: 0.4)),
            ),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Icon(Icons.error_outline, color: tone.foreground),
                const SizedBox(width: AppSpacing.s12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        title,
                        style: theme.textTheme.bodyMedium?.copyWith(
                          color: tone.foreground,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                      const SizedBox(height: AppSpacing.s4),
                      Text(
                        message,
                        style: theme.textTheme.bodyMedium?.copyWith(
                          color: tone.foreground,
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: AppSpacing.s12),
        AppButton(
          onPressed: onRetry,
          isSecondary: true,
          icon: Icons.refresh,
          child: Text(retryLabel),
        ),
      ],
    );
  }
}

/// A scrolling page that can always be pulled down to refresh, even when
/// its content is short (an empty or error state).
class AppRefreshList extends StatelessWidget {
  const AppRefreshList({
    super.key,
    required this.onRefresh,
    required this.children,
    this.padding,
  });

  final Future<void> Function() onRefresh;
  final List<Widget> children;

  /// Defaults to [AppSpacing.s24] all round on a phone, and on a wide screen
  /// to side padding that keeps the content [AppSizes.maxContentWidth] wide.
  final EdgeInsetsGeometry? padding;

  @override
  Widget build(BuildContext context) {
    return RefreshIndicator(
      onRefresh: onRefresh,
      child: ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: padding ?? contentPadding(context, vertical: AppSpacing.s24),
        children: children,
      ),
    );
  }
}
