import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/navigation/app_router.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/bookings/data/manila_time.dart';
import 'package:mobile/features/bookings/presentation/widgets/wizard_common.dart';
import 'package:mobile/features/history/data/history_labels.dart';
import 'package:mobile/features/history/data/history_models.dart';
import 'package:mobile/features/history/presentation/providers/history_providers.dart';
import 'package:mobile/features/history/presentation/screens/document_screen.dart';
import 'package:mobile/features/history/presentation/widgets/history_widgets.dart';
import 'package:mobile/shared/widgets/app_card.dart';
import 'package:mobile/shared/widgets/app_states.dart';
import 'package:mobile/shared/widgets/app_motion.dart';
import 'package:mobile/shared/widgets/app_text.dart';

/// "My Documents": every document issued to the client, newest first.
class DocumentsScreen extends ConsumerWidget {
  const DocumentsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final documents = ref.watch(myDocumentsProvider);

    Future<void> refresh() async {
      ref.invalidate(myDocumentsProvider);
      await ref.read(myDocumentsProvider.future);
    }

    Widget failed(String message) => RefreshableList(
      onRefresh: refresh,
      children: [
        LoadFailedView(
          message: message,
          onRetry: () => ref.invalidate(myDocumentsProvider),
        ),
      ],
    );

    return Scaffold(
      appBar: AppBar(title: const AppText(AppString.myDocuments)),
      body: SafeArea(
        child: documents.when(
          loading: () => const AppSkeletonList(
            semanticLabel: 'Loading your documents',
            itemBuilder: _documentSkeleton,
          ),
          error: (_, _) => failed('Something went wrong. Please try again.'),
          data: (lookup) {
            final result = lookup.data;
            if (result == null) {
              return failed(
                lookup.failure ?? 'Something went wrong. Please try again.',
              );
            }
            final items = result.value;
            return RefreshableList(
              onRefresh: refresh,
              children: [
                if (result.fromCache) ...[
                  SavedCopyNotice(savedAt: result.cachedAt!),
                  const SizedBox(height: AppSpacing.s12),
                ],
                if (items.isEmpty)
                  EmptyState(
                    icon: Icons.description_outlined,
                    title: 'No documents yet',
                    message:
                        'Certificates and permits issued to you after your '
                        'visit appear here.',
                    actionLabel: 'View my bookings',
                    onAction: () => context.push(AppRoutes.transactions),
                    secondaryActionLabel: 'Check again',
                    onSecondaryAction: refresh,
                  )
                else
                  for (final document in items)
                    Padding(
                      padding: const EdgeInsets.only(bottom: AppSpacing.s12),
                      child: _DocumentCard(document: document),
                    ),
              ],
            );
          },
        ),
      ),
    );
  }
}

/// A document card has a type, a number and four short lines.
Widget _documentSkeleton(BuildContext context, int index) =>
    const SkeletonCard(lines: 5);

class _DocumentCard extends StatelessWidget {
  const _DocumentCard({required this.document});

  final DocumentSummary document;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final muted = theme.textTheme.bodySmall?.copyWith(
      color: theme.colorScheme.onSurfaceVariant,
    );
    final validUntil = document.validUntil;
    return AppCard(
      onTap: () => context.push(
        AppRoutes.document,
        extra: DocumentArgs(
          documentId: document.id,
          documentNumber: document.documentNumber,
        ),
      ),
      padding: const EdgeInsets.all(AppSpacing.s16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: Text(
                  documentTypeLabel(document.documentType),
                  style: theme.textTheme.titleMedium?.copyWith(
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ),
              const SizedBox(width: AppSpacing.s8),
              StatusChip(
                label: documentStatusLabel(document.status),
                tone: documentTone(document.status),
              ),
            ],
          ),
          const SizedBox(height: 2),
          AppHero(
            tag: AppHeroTags.document(document.id),
            child: Text(
              document.documentNumber,
              style: theme.textTheme.bodyLarge,
            ),
          ),
          const SizedBox(height: AppSpacing.s8),
          Text(
            '${document.serviceName} · ${document.locationName}',
            style: muted,
          ),
          Text(
            context.l10n.issued(dateLabel(manilaDateKey(document.issuedAt))),
            style: muted,
          ),
          if (validUntil != null)
            Text(context.l10n.validUntil(dateLabel(validUntil)), style: muted),
          Text(context.l10n.booking2(document.referenceNumber), style: muted),
        ],
      ),
    );
  }
}
