import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/network/network_status.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/core/widgets/offline_banner.dart';
import 'package:mobile/features/bookings/data/booking_format.dart';
import 'package:mobile/features/bookings/presentation/providers/booking_wizard_controller.dart';
import 'package:mobile/shared/widgets/app_button.dart';
import 'package:mobile/shared/widgets/app_states.dart';
import 'package:mobile/shared/widgets/app_text.dart';

/// One line of a booking summary: a Service, where and when, and its fee.
class FeeLine {
  const FeeLine({
    required this.serviceName,
    required this.detail,
    required this.feeCentavos,
  });

  final String serviceName;
  final String detail;
  final int feeCentavos;
}

/// Each Service on its own line with its own fee, then the total.
class BookingFeeLines extends StatelessWidget {
  const BookingFeeLines({
    super.key,
    required this.lines,
    required this.totalCentavos,
  });

  final List<FeeLine> lines;
  final int totalCentavos;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        for (final line in lines) ...[
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      line.serviceName,
                      style: theme.textTheme.bodyLarge?.copyWith(
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      line.detail,
                      style: theme.textTheme.bodySmall?.copyWith(
                        color: theme.colorScheme.onSurfaceVariant,
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: AppSpacing.s12),
              Text(
                formatPesos(line.feeCentavos),
                style: theme.textTheme.bodyLarge?.copyWith(
                  fontWeight: FontWeight.w600,
                ),
              ),
            ],
          ),
          const Divider(height: AppSpacing.s24),
        ],
        Row(
          children: [
            Expanded(
              child: AppText(
                AppString.total,
                style: theme.textTheme.titleMedium?.copyWith(
                  fontWeight: FontWeight.w700,
                ),
              ),
            ),
            Text(
              formatPesos(totalCentavos),
              style: theme.textTheme.titleMedium?.copyWith(
                fontWeight: FontWeight.w700,
              ),
            ),
          ],
        ),
      ],
    );
  }
}

/// "Step 2 of 6" with a progress bar. The confirmation has no step number.
class StepHeader extends StatelessWidget {
  const StepHeader({super.key, required this.step});

  final WizardStep step;

  static const _titles = <WizardStep, String>{
    WizardStep.service: 'Service',
    WizardStep.location: 'Location',
    WizardStep.slot: 'Date and time',
    WizardStep.cart: 'Your services',
    WizardStep.questions: 'Questions',
    WizardStep.review: 'Review',
  };

  @override
  Widget build(BuildContext context) {
    final title = _titles[step];
    if (title == null) return const SizedBox.shrink();
    final theme = Theme.of(context);
    final number = WizardStep.values.indexOf(step) + 1;
    final total = _titles.length;
    return Padding(
      padding: const EdgeInsets.only(bottom: AppSpacing.s16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            context.l10n.stepOf(number, total, title),
            style: theme.textTheme.labelLarge?.copyWith(
              color: theme.colorScheme.primary,
              fontWeight: FontWeight.w600,
            ),
          ),
          const SizedBox(height: AppSpacing.s8),
          ClipRRect(
            borderRadius: AppRadii.pillRadius,
            child: LinearProgressIndicator(
              value: number / total,
              minHeight: 6,
              backgroundColor: theme.colorScheme.surfaceContainerHigh,
            ),
          ),
        ],
      ),
    );
  }
}

/// A tappable choice that shows whether it is picked.
class ChoiceTile extends StatelessWidget {
  const ChoiceTile({
    super.key,
    required this.title,
    required this.selected,
    this.subtitle,
    this.onTap,
  });

  final String title;
  final String? subtitle;
  final bool selected;

  /// Null makes the tile unavailable.
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final tile = Material(
      color: selected
          ? scheme.primaryContainer.withValues(alpha: 0.45)
          : scheme.surfaceContainerLow,
      shape: RoundedRectangleBorder(
        borderRadius: AppRadii.mediumRadius,
        side: BorderSide(
          color: selected ? scheme.primary : scheme.outlineVariant,
          width: selected ? 1.5 : 1,
        ),
      ),
      child: InkWell(
        borderRadius: AppRadii.mediumRadius,
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.all(AppSpacing.s16),
          child: Row(
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      title,
                      style: theme.textTheme.bodyLarge?.copyWith(
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                    if (subtitle != null && subtitle!.isNotEmpty) ...[
                      const SizedBox(height: 2),
                      Text(
                        subtitle!,
                        style: theme.textTheme.bodySmall?.copyWith(
                          color: scheme.onSurfaceVariant,
                        ),
                      ),
                    ],
                  ],
                ),
              ),
              if (selected)
                Icon(Icons.check_circle, color: scheme.primary, size: 22),
            ],
          ),
        ),
      ),
    );
    return Semantics(
      button: true,
      selected: selected,
      enabled: onTap != null,
      child: Opacity(opacity: onTap == null ? 0.55 : 1, child: tile),
    );
  }
}

/// A red box that says why something did not go through.
class ProblemBanner extends StatelessWidget {
  const ProblemBanner({super.key, required this.title, required this.message});

  final String title;
  final String message;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    return Semantics(
      liveRegion: true,
      child: Container(
        width: double.infinity,
        padding: const EdgeInsets.all(AppSpacing.s16),
        decoration: BoxDecoration(
          color: scheme.errorContainer.withValues(alpha: 0.5),
          borderRadius: AppRadii.mediumRadius,
          border: Border.all(color: scheme.error.withValues(alpha: 0.4)),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              title,
              style: theme.textTheme.bodyMedium?.copyWith(
                fontWeight: FontWeight.w700,
              ),
            ),
            const SizedBox(height: 4),
            Text(message, style: theme.textTheme.bodyMedium),
          ],
        ),
      ),
    );
  }
}

/// "Something went wrong while loading", with a way to try again.
///
/// The shared [ErrorState], kept under this name for the booking,
/// payment, history and verification screens.
class LoadFailedView extends StatelessWidget {
  const LoadFailedView({
    super.key,
    required this.message,
    required this.onRetry,
  });

  final String message;
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) {
    return ErrorState(message: message, onRetry: onRetry);
  }
}

/// A centred spinner with a short line under it.
///
/// Only for work the user started (e.g. "Reserving your slots"). For list or
/// detail data use skeletons ([AppSkeletonList]).
class LoadingView extends StatelessWidget {
  const LoadingView({super.key, required this.label});

  final String label;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: AppSpacing.s32),
      child: Center(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const CircularProgressIndicator(),
            const SizedBox(height: AppSpacing.s12),
            Text(label),
          ],
        ),
      ),
    );
  }
}

/// A step's list while it loads: choice-tile shaped placeholders, announced
/// to screen readers as [label].
class StepSkeleton extends StatelessWidget {
  const StepSkeleton({super.key, required this.label, this.count = 3});

  final String label;
  final int count;

  @override
  Widget build(BuildContext context) {
    return AppSkeletonList(
      semanticLabel: label,
      itemCount: count,
      shrinkWrap: true,
      padding: EdgeInsets.zero,
      itemBuilder: (_, _) => const SkeletonCard(lines: 1, showChip: false),
    );
  }
}

/// Back and next, at the bottom of a step.
class WizardActions extends StatelessWidget {
  const WizardActions({
    super.key,
    required this.onNext,
    required this.nextLabel,
    this.onBack,
    this.backLabel = 'Back',
    this.isLoading = false,
    this.needsConnection = false,
  });

  final VoidCallback? onNext;
  final String nextLabel;
  final VoidCallback? onBack;
  final String backLabel;
  final bool isLoading;

  /// Next sends something to the server (confirm, pay): offline it is
  /// disabled, with a note saying why (read-only offline mode, R023).
  final bool needsConnection;

  @override
  Widget build(BuildContext context) {
    if (!needsConnection) return _build(onNext, offline: false);
    return Consumer(
      builder: (context, ref, _) {
        final offline = ref.watch(isOfflineProvider);
        return _build(offline ? null : onNext, offline: offline);
      },
    );
  }

  Widget _build(VoidCallback? next, {required bool offline}) {
    return Padding(
      padding: const EdgeInsets.only(top: AppSpacing.s24),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              if (onBack != null) ...[
                AppTextButton(onPressed: onBack, child: Text(backLabel)),
                const SizedBox(width: AppSpacing.s8),
              ],
              Expanded(
                child: AppButton(
                  onPressed: next,
                  isLoading: isLoading,
                  child: Text(nextLabel),
                ),
              ),
            ],
          ),
          if (offline) const OfflineActionNote(show: true),
        ],
      ),
    );
  }
}

/// How many choices a list needs before it gets a search box.
const int kSearchThreshold = 5;

/// A list of choices that can be narrowed by typing, once it is long enough
/// to need it ([kSearchThreshold]). [matches] says whether an item fits the
/// typed text (already lower-cased and trimmed).
class SearchableChoices<T> extends StatefulWidget {
  const SearchableChoices({
    super.key,
    required this.items,
    required this.matches,
    required this.itemBuilder,
    required this.searchLabel,
    this.noMatchText = 'Nothing matches your search.',
  });

  final List<T> items;
  final bool Function(T item, String query) matches;
  final Widget Function(BuildContext context, T item) itemBuilder;

  /// "Search services": the field's label, also read by screen readers.
  final String searchLabel;
  final String noMatchText;

  @override
  State<SearchableChoices<T>> createState() => _SearchableChoicesState<T>();
}

class _SearchableChoicesState<T> extends State<SearchableChoices<T>> {
  final TextEditingController _query = TextEditingController();

  @override
  void dispose() {
    _query.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final searchable = widget.items.length > kSearchThreshold;
    final query = _query.text.trim().toLowerCase();
    final shown = query.isEmpty
        ? widget.items
        : [
            for (final item in widget.items)
              if (widget.matches(item, query)) item,
          ];

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (searchable) ...[
          TextField(
            controller: _query,
            onChanged: (_) => setState(() {}),
            textInputAction: TextInputAction.search,
            decoration: InputDecoration(
              labelText: widget.searchLabel,
              prefixIcon: const Icon(Icons.search),
              border: const OutlineInputBorder(),
              suffixIcon: query.isEmpty
                  ? null
                  : IconButton(
                      tooltip: 'Clear search',
                      icon: const Icon(Icons.close),
                      onPressed: () => setState(_query.clear),
                    ),
            ),
          ),
          const SizedBox(height: AppSpacing.s12),
        ],
        if (shown.isEmpty)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: AppSpacing.s16),
            child: Text(
              widget.noMatchText,
              style: theme.textTheme.bodyMedium?.copyWith(
                color: theme.colorScheme.onSurfaceVariant,
              ),
            ),
          )
        else
          for (final item in shown)
            Padding(
              padding: const EdgeInsets.only(bottom: AppSpacing.s12),
              child: widget.itemBuilder(context, item),
            ),
      ],
    );
  }
}
