import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/bookings/presentation/widgets/wizard_common.dart';
import 'package:mobile/features/payments/data/payment_models.dart';
import 'package:mobile/features/payments/presentation/providers/receipt_providers.dart';
import 'package:mobile/shared/widgets/app_toast.dart';
import 'package:mobile/shared/widgets/app_button.dart';
import 'package:mobile/shared/widgets/app_states.dart';

/// What the receipt screen needs to open.
class ReceiptArgs {
  const ReceiptArgs({required this.paymentId, required this.receiptNumber});

  final int paymentId;
  final String receiptNumber;
}

/// The e-Receipt of a paid payment: read it on screen, or save the PDF.
class ReceiptScreen extends ConsumerStatefulWidget {
  const ReceiptScreen({super.key, required this.args});

  final ReceiptArgs args;

  @override
  ConsumerState<ReceiptScreen> createState() => _ReceiptScreenState();
}

class _ReceiptScreenState extends ConsumerState<ReceiptScreen> {
  bool _saving = false;

  ReceiptKey get _key => (
    paymentId: widget.args.paymentId,
    receiptNumber: widget.args.receiptNumber,
  );

  Future<void> _download(ReceiptFile file) async {
    setState(() => _saving = true);
    try {
      final savedTo = await ref.read(receiptSaverProvider)(file);
      if (!mounted) return;
      // Nothing to say when the client closed the dialog.
      if (savedTo != null) {
        AppToast.show(
          context,
          title: 'Saved',
          message: 'Your e-Receipt was saved.',
          type: AppToastType.success,
        );
      }
    } catch (_) {
      if (!mounted) return;
      AppToast.show(
        context,
        title: 'Could not save',
        message: 'The e-Receipt could not be saved. Please try again.',
        type: AppToastType.error,
      );
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final receipt = ref.watch(receiptProvider(_key));
    final file = receipt.value?.data;
    final theme = Theme.of(context);

    return Scaffold(
      appBar: AppBar(title: const Text('e-Receipt')),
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
              child: Text(
                widget.args.receiptNumber,
                style: theme.textTheme.titleMedium?.copyWith(
                  fontWeight: FontWeight.w700,
                ),
              ),
            ),
            Expanded(
              child: receipt.when(
                loading: () => const SkeletonDocumentPage(
                  semanticLabel: 'Loading your e-Receipt',
                ),
                error: (_, _) =>
                    _failed('Something went wrong. Please try again.'),
                data: (lookup) {
                  final loaded = lookup.data;
                  if (loaded == null) {
                    return _failed(
                      lookup.failure ??
                          'Something went wrong. Please try again.',
                    );
                  }
                  return ref.watch(receiptViewBuilderProvider)(loaded);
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
                child: const Text('Download PDF'),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _failed(String message) {
    return SingleChildScrollView(
      padding: const EdgeInsets.all(AppSpacing.s24),
      child: LoadFailedView(
        message: message,
        onRetry: () => ref.invalidate(receiptProvider(_key)),
      ),
    );
  }
}
