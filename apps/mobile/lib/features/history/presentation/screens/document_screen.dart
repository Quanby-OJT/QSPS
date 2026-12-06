import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/network/network_status.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/core/widgets/offline_banner.dart';
import 'package:mobile/features/bookings/data/booking_format.dart';
import 'package:mobile/features/bookings/data/manila_time.dart';
import 'package:mobile/features/bookings/presentation/widgets/wizard_common.dart';
import 'package:mobile/features/history/data/history_labels.dart';
import 'package:mobile/features/history/data/history_models.dart';
import 'package:mobile/features/history/presentation/providers/history_providers.dart';
import 'package:mobile/features/history/presentation/widgets/history_widgets.dart';
import 'package:mobile/features/payments/data/payment_models.dart';
import 'package:mobile/shared/widgets/app_toast.dart';
import 'package:mobile/shared/widgets/app_button.dart';
import 'package:mobile/shared/widgets/app_card.dart';
import 'package:mobile/shared/widgets/app_states.dart';
import 'package:mobile/shared/widgets/app_motion.dart';
import 'package:mobile/shared/widgets/app_text.dart';

/// What the document screen needs to open.
class DocumentArgs {
  const DocumentArgs({required this.documentId, required this.documentNumber});

  final int documentId;
  final String documentNumber;
}

/// One issued document: read it on screen, or save the PDF.
class DocumentScreen extends ConsumerStatefulWidget {
  const DocumentScreen({super.key, required this.args});

  final DocumentArgs args;

  @override
  ConsumerState<DocumentScreen> createState() => _DocumentScreenState();
}

class _DocumentScreenState extends ConsumerState<DocumentScreen> {
  bool _saving = false;

  DocumentKey get _key => (
    documentId: widget.args.documentId,
    documentNumber: widget.args.documentNumber,
  );

  Future<void> _download(ReceiptFile file) async {
    setState(() => _saving = true);
    try {
      final savedTo = await ref.read(documentSaverProvider)(file);
      if (!mounted) return;
      // Nothing to say when the client closed the dialog.
      if (savedTo != null) {
        AppToast.show(
          context,
          title: 'Saved',
          message: 'Your document was saved.',
          type: AppToastType.success,
        );
      }
    } catch (_) {
      if (!mounted) return;
      AppToast.show(
        context,
        title: 'Could not save',
        message: 'The document could not be saved. Please try again.',
        type: AppToastType.error,
      );
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final document = ref.watch(documentPdfProvider(_key));
    final file = document.value?.data;
    final theme = Theme.of(context);

    return Scaffold(
      appBar: AppBar(title: const AppText(AppString.document)),
      body: SafeArea(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(
                AppSpacing.s24,
                AppSpacing.s16,
                AppSpacing.s24,
                AppSpacing.s8,
              ),
              child: AppHero(
                tag: AppHeroTags.document(widget.args.documentId),
                child: Text(
                  widget.args.documentNumber,
                  style: theme.textTheme.titleMedium?.copyWith(
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ),
            ),
            Expanded(
              child: document.when(
                loading: () => const SkeletonDocumentPage(
                  semanticLabel: 'Loading your document',
                ),
                error: (_, _) =>
                    _failed('Something went wrong. Please try again.'),
                data: (lookup) {
                  final loaded = lookup.data;
                  if (loaded == null) {
                    return _failed(
                      lookup.failure ??
                          'Something went wrong. Please try again.',
                      noConnection: lookup.noConnection,
                    );
                  }
                  return ref.watch(documentViewBuilderProvider)(loaded);
                },
              ),
            ),
            Padding(
              padding: const EdgeInsets.all(AppSpacing.s24),
              child: AppButton(
                onPressed: file == null || _saving
                    ? null
                    : () => _download(file),
                isLoading: _saving,
                child: const AppText(AppString.saveAsPdf),
              ),
            ),
          ],
        ),
      ),
    );
  }

  /// The PDF could not be fetched. Offline, the details saved with "My
  /// Documents" are shown above "Try again", so the client still has the
  /// document's number, status and validity at hand.
  Widget _failed(String message, {bool noConnection = false}) {
    final offline = noConnection || ref.watch(isOfflineProvider);
    final saved = offline
        ? ref.watch(savedDocumentProvider(widget.args.documentId)).value
        : null;
    return SingleChildScrollView(
      padding: const EdgeInsets.all(AppSpacing.s24),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (saved != null) ...[
            SavedDocumentDetails(
              document: saved.value,
              savedAt: saved.cachedAt!,
            ),
            const SizedBox(height: AppSpacing.s16),
          ],
          LoadFailedView(
            message: message,
            onRetry: () => ref.invalidate(documentPdfProvider(_key)),
          ),
        ],
      ),
    );
  }
}

/// A document's details from the phone's saved copy: shown when the PDF
/// needs a connection the phone does not have.
class SavedDocumentDetails extends StatelessWidget {
  const SavedDocumentDetails({
    super.key,
    required this.document,
    required this.savedAt,
  });

  final DocumentSummary document;
  final DateTime savedAt;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final theme = Theme.of(context);
    final validUntil = document.validUntil;
    return AppCard(
      key: const ValueKey('saved-document-details'),
      padding: const EdgeInsets.all(AppSpacing.s16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            l10n.offlineDocumentDetails,
            style: theme.textTheme.titleMedium?.copyWith(
              fontWeight: FontWeight.w700,
            ),
          ),
          const SizedBox(height: AppSpacing.s8),
          DetailRow(
            label: l10n.offlineDocumentType,
            value: documentTypeLabel(document.documentType),
          ),
          DetailRow(
            label: l10n.offlineDocumentStatus,
            value: documentStatusLabel(document.status),
          ),
          DetailRow(
            label: l10n.offlineDocumentIssued,
            value: deadlineLabel(document.issuedAt),
          ),
          if (validUntil != null)
            DetailRow(
              label: l10n.offlineDocumentValidUntil,
              value: dateLabel(validUntil),
            ),
          DetailRow(
            label: l10n.offlineDocumentService,
            value: document.serviceName,
          ),
          DetailRow(
            label: l10n.offlineDocumentLocation,
            value: document.locationName,
          ),
          DetailRow(
            label: l10n.offlineDocumentReference,
            value: document.referenceNumber,
          ),
          OfflineActionNote(
            show: true,
            message: l10n.offlineDocumentNeedsConnection(
              deadlineLabel(savedAt),
            ),
          ),
        ],
      ),
    );
  }
}
