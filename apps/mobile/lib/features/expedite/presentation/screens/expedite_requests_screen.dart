import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/navigation/app_router.dart';
import 'package:mobile/core/theme/app_colors.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/bookings/data/booking_format.dart';
import 'package:mobile/features/bookings/data/manila_time.dart';
import 'package:mobile/features/bookings/presentation/providers/bookings_providers.dart';
import 'package:mobile/features/expedite/data/expedite_models.dart';
import 'package:mobile/features/expedite/expedite_routes.dart';
import 'package:mobile/features/expedite/presentation/providers/expedite_providers.dart';
import 'package:mobile/shared/widgets/app_button.dart';
import 'package:mobile/shared/widgets/app_card.dart';
import 'package:mobile/shared/widgets/app_states.dart';
import 'package:mobile/shared/widgets/status_chip.dart';
import 'package:mobile/shared/layout/app_layout.dart';

/// "Expedite requests": what expedite is, whether it is open, a way to ask,
/// and the status of every request sent.
class ExpediteRequestsScreen extends ConsumerWidget {
  const ExpediteRequestsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final requests = ref.watch(myExpediteRequestsProvider);
    final enabled = ref.watch(expediteEnabledProvider);

    Future<void> refresh() async {
      ref
        ..invalidate(myExpediteRequestsProvider)
        ..invalidate(expediteEnabledProvider);
      await ref.read(myExpediteRequestsProvider.future);
    }

    Future<void> newRequest() async {
      await context.push(ExpediteRoutes.newRequest);
      ref.invalidate(myExpediteRequestsProvider);
    }

    return Scaffold(
      appBar: AppBar(title: const Text('Expedite requests')),
      body: SafeArea(
        child: switch (requests) {
          AsyncData(:final value) when value.failed => ErrorState(
            message: value.failure!,
            onRetry: () => ref.invalidate(myExpediteRequestsProvider),
          ),
          AsyncData(:final value) => AppRefreshList(
            onRefresh: refresh,
            padding: contentPadding(context, side: AppSpacing.s16),
            children: [
              _Intro(
                enabled: enabled.value,
                hasPending: value.data!.any(
                  (request) => request.phase == ExpeditePhase.pending,
                ),
                onNewRequest: newRequest,
                onRetrySettings: () => ref.invalidate(expediteEnabledProvider),
              ),
              const SizedBox(height: AppSpacing.s16),
              if (value.data!.isEmpty)
                const EmptyState(
                  icon: Icons.bolt_outlined,
                  title: 'No expedite requests yet',
                  message:
                      'When you send a request, its status shows here: '
                      'waiting, approved or rejected.',
                )
              else
                for (final request in value.data!)
                  Padding(
                    padding: const EdgeInsets.only(bottom: AppSpacing.s12),
                    child: ExpediteRequestCard(request: request),
                  ),
            ],
          ),
          AsyncError() => ErrorState(
            message: 'Your expedite requests could not be loaded.',
            onRetry: () => ref.invalidate(myExpediteRequestsProvider),
          ),
          _ => const AppSkeletonList(
            semanticLabel: 'Loading your expedite requests',
            itemCount: 3,
          ),
        },
      ),
    );
  }
}

/// What expedite is, and the way to ask, or why asking is not possible now.
class _Intro extends StatelessWidget {
  const _Intro({
    required this.enabled,
    required this.hasPending,
    required this.onNewRequest,
    required this.onRetrySettings,
  });

  /// Null while the setting loads.
  final Lookup<bool>? enabled;
  final bool hasPending;
  final VoidCallback onNewRequest;
  final VoidCallback onRetrySettings;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final setting = enabled;

    Widget action;
    if (setting == null) {
      action = const AppSkeleton(height: AppSizes.buttonHeight);
    } else if (setting.failed) {
      action = ErrorState(
        compact: true,
        message: 'Could not check whether expedite requests are open.',
        onRetry: onRetrySettings,
      );
    } else if (setting.data != true) {
      action = const ExpediteClosedNotice();
    } else if (hasPending) {
      action = Text(
        'You already have a request waiting for a decision. You can send '
        'another one once BOQ staff have decided.',
        style: theme.textTheme.bodyMedium,
      );
    } else {
      action = AppButton(
        onPressed: onNewRequest,
        icon: Icons.bolt_outlined,
        child: const Text('Request an expedite'),
      );
    }

    return AppCard(
      padding: const EdgeInsets.all(AppSpacing.s16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            'Need a date with no open slot?',
            style: theme.textTheme.titleMedium?.copyWith(
              fontWeight: FontWeight.w700,
            ),
          ),
          const SizedBox(height: AppSpacing.s8),
          Text(
            'Ask BOQ to fit you in, for example before urgent travel. Staff '
            'review each request. If it is approved you get a booking in a '
            'slot, which you then pay for like any other booking.',
            style: theme.textTheme.bodyMedium?.copyWith(
              color: theme.colorScheme.onSurfaceVariant,
            ),
          ),
          const SizedBox(height: AppSpacing.s16),
          action,
        ],
      ),
    );
  }
}

/// Shown, instead of the request button or form, when BOQ has turned
/// expedite requests off.
class ExpediteClosedNotice extends StatelessWidget {
  const ExpediteClosedNotice({super.key});

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final tone = AppColors.of(context).tone(StatusTone.info);
    return Semantics(
      container: true,
      child: Container(
        padding: const EdgeInsets.all(AppSpacing.s12),
        decoration: BoxDecoration(
          color: tone.background,
          borderRadius: AppRadii.smallRadius,
        ),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Icon(Icons.info_outline, color: tone.foreground),
            const SizedBox(width: AppSpacing.s12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    kExpediteClosedTitle,
                    style: theme.textTheme.bodyLarge?.copyWith(
                      color: tone.foreground,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                  const SizedBox(height: AppSpacing.s4),
                  Text(
                    kExpediteClosedMessage,
                    style: theme.textTheme.bodyMedium?.copyWith(
                      color: tone.foreground,
                    ),
                  ),
                  const SizedBox(height: AppSpacing.s8),
                  TextButton(
                    style: TextButton.styleFrom(
                      foregroundColor: tone.foreground,
                      padding: EdgeInsets.zero,
                      minimumSize: const Size(0, AppSizes.minTapTarget),
                    ),
                    onPressed: () => context.push(AppRoutes.book),
                    child: const Text('Book an open slot'),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

const String kExpediteClosedTitle = 'Expedite requests are closed';
const String kExpediteClosedMessage =
    'BOQ is not taking expedite requests right now. You can still book any '
    'slot that is open.';

/// The words and tone for a request's status.
({String label, StatusTone tone}) expeditePhaseLabel(ExpediteRequest request) {
  return switch (request.phase) {
    ExpeditePhase.pending => (
      label: 'Waiting for approval',
      tone: StatusTone.waiting,
    ),
    ExpeditePhase.approved => (label: 'Approved', tone: StatusTone.good),
    ExpeditePhase.rejected => (label: 'Rejected', tone: StatusTone.bad),
    ExpeditePhase.closed => (label: 'Cancelled', tone: StatusTone.neutral),
  };
}

/// One request: what was asked, where it stands, and what to do next.
class ExpediteRequestCard extends StatelessWidget {
  const ExpediteRequestCard({super.key, required this.request});

  final ExpediteRequest request;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final status = expeditePhaseLabel(request);
    final muted = theme.textTheme.bodySmall?.copyWith(
      color: theme.colorScheme.onSurfaceVariant,
    );
    final slot = request.assignedSlot;
    final hold = request.holdExpiresAt;
    final rejection = request.rejectionReason;
    final document = request.travelDocumentName;

    return AppCard(
      padding: const EdgeInsets.all(AppSpacing.s16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: Text(
                  request.serviceName,
                  style: theme.textTheme.bodyLarge?.copyWith(
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ),
              const SizedBox(width: AppSpacing.s8),
              StatusChip(label: status.label, tone: status.tone),
            ],
          ),
          const SizedBox(height: AppSpacing.s4),
          Text(request.referenceNumber, style: muted),
          const SizedBox(height: AppSpacing.s8),
          Text(
            'Asked for ${dateLabel(request.requestedDate)} at '
            '${request.locationName}',
            style: theme.textTheme.bodyMedium,
          ),
          const SizedBox(height: AppSpacing.s4),
          Text(
            request.reason,
            maxLines: 3,
            overflow: TextOverflow.ellipsis,
            style: muted,
          ),
          if (document != null) ...[
            const SizedBox(height: AppSpacing.s4),
            Row(
              children: [
                Icon(
                  Icons.attach_file,
                  size: AppSizes.iconSmall,
                  color: theme.colorScheme.onSurfaceVariant,
                ),
                const SizedBox(width: AppSpacing.s4),
                Expanded(child: Text(document, style: muted)),
              ],
            ),
          ],
          if (request.phase == ExpeditePhase.pending) ...[
            const SizedBox(height: AppSpacing.s8),
            Text(
              'BOQ staff will review your request. You will be notified of '
              'the decision.',
              style: theme.textTheme.bodyMedium,
            ),
          ],
          if (rejection != null && request.phase == ExpeditePhase.rejected) ...[
            const SizedBox(height: AppSpacing.s8),
            Text(
              'Reason: $rejection',
              style: theme.textTheme.bodyMedium?.copyWith(
                fontWeight: FontWeight.w600,
              ),
            ),
          ],
          if (request.phase == ExpeditePhase.approved) ...[
            if (slot != null) ...[
              const SizedBox(height: AppSpacing.s8),
              Text(
                'Booked for '
                '${slotDetail(request.locationName, slot.startsAt, slot.endsAt)}',
                style: theme.textTheme.bodyMedium?.copyWith(
                  fontWeight: FontWeight.w600,
                ),
              ),
            ],
            if (request.awaitsPayment && hold != null) ...[
              const SizedBox(height: AppSpacing.s4),
              Text(
                'Pay ${formatPesos(request.feeCentavos)} by '
                '${deadlineLabel(hold)} to keep this slot.',
                style: theme.textTheme.bodyMedium,
              ),
            ],
            const SizedBox(height: AppSpacing.s12),
            AppButton(
              isSecondary: !request.awaitsPayment,
              onPressed: () =>
                  context.push(AppRoutes.transaction(request.bookingId)),
              child: Text(
                request.awaitsPayment ? 'Open booking to pay' : 'Open booking',
              ),
            ),
          ],
          const SizedBox(height: AppSpacing.s8),
          Text(
            'Sent ${dateLabel(manilaDateKey(request.createdAt))}',
            style: muted,
          ),
        ],
      ),
    );
  }
}
