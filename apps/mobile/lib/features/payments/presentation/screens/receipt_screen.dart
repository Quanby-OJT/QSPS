import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/bookings/presentation/widgets/wizard_common.dart';
import 'package:mobile/features/payments/data/payment_models.dart';
import 'package:mobile/features/payments/presentation/providers/receipt_actions.dart';
import 'package:mobile/features/payments/presentation/providers/receipt_providers.dart';
import 'package:mobile/features/payments/presentation/widgets/payment_brand.dart';
import 'package:mobile/shared/widgets/app_toast.dart';
import 'package:mobile/shared/widgets/app_button.dart';
import 'package:mobile/shared/widgets/app_states.dart';
import 'package:mobile/shared/layout/app_layout.dart';
import 'package:mobile/shared/widgets/app_text.dart';

/// What the receipt screen needs to open.
class ReceiptArgs {
  const ReceiptArgs({
    required this.paymentId,
    required this.receiptNumber,
    this.transactionNumber,
    this.isSimulated = false,
  });

  final int paymentId;
  final String receiptNumber;

  /// The gateway's transaction number, when the screen that opened this one
  /// knew it. The PDF prints it too.
  final String? transactionNumber;

  /// A demo receipt for a simulated payment.
  final bool isSimulated;
}

/// The e-Receipt of a paid payment: read it on screen, or save the PDF.
class ReceiptScreen extends ConsumerStatefulWidget {
  const ReceiptScreen({super.key, required this.args});

  final ReceiptArgs args;

  @override
  ConsumerState<ReceiptScreen> createState() => _ReceiptScreenState();
}

/// Which receipt action is running, so only its button shows a spinner.
enum _ReceiptBusy { none, saving, sharing, printing }

class _ReceiptScreenState extends ConsumerState<ReceiptScreen> {
  _ReceiptBusy _busy = _ReceiptBusy.none;

  ReceiptKey get _key => (
    paymentId: widget.args.paymentId,
    receiptNumber: widget.args.receiptNumber,
  );

  Future<void> _download(ReceiptFile file) async {
    setState(() => _busy = _ReceiptBusy.saving);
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
      if (mounted) setState(() => _busy = _ReceiptBusy.none);
    }
  }

  /// Hands the PDF to another app through the phone's share sheet.
  Future<void> _share(ReceiptFile file, Rect? origin) async {
    setState(() => _busy = _ReceiptBusy.sharing);
    try {
      final opened = await ref
          .read(receiptActionsProvider)
          .share(file, origin: origin);
      if (!mounted) return;
      if (!opened) {
        AppToast.error(context, kReceiptShareFailedMessage);
      }
    } catch (_) {
      if (mounted) AppToast.error(context, kReceiptShareFailedMessage);
    } finally {
      if (mounted) setState(() => _busy = _ReceiptBusy.none);
    }
  }

  /// Opens the phone's print dialog. Nothing to say when the client closes
  /// it without printing.
  Future<void> _print(ReceiptFile file) async {
    setState(() => _busy = _ReceiptBusy.printing);
    try {
      await ref.read(receiptActionsProvider).printFile(file);
    } catch (_) {
      if (mounted) AppToast.error(context, kReceiptPrintFailedMessage);
    } finally {
      if (mounted) setState(() => _busy = _ReceiptBusy.none);
    }
  }

  @override
  Widget build(BuildContext context) {
    final receipt = ref.watch(receiptProvider(_key));
    final file = receipt.value?.data;

    return Scaffold(
      appBar: AppBar(title: const AppText(AppString.eReceipt)),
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
              child: _ReceiptHeading(args: widget.args),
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
              padding: const EdgeInsets.fromLTRB(
                AppSpacing.s24,
                AppSpacing.s16,
                AppSpacing.s24,
                AppSpacing.s24,
              ),
              child: _ReceiptActionsBar(
                busy: _busy,
                onDownload: file == null ? null : () => _download(file),
                onShare: file == null ? null : (origin) => _share(file, origin),
                onPrint: file == null ? null : () => _print(file),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _failed(String message) {
    return SingleChildScrollView(
      padding: contentPadding(context, vertical: AppSpacing.s24),
      child: LoadFailedView(
        message: message,
        onRetry: () => ref.invalidate(receiptProvider(_key)),
      ),
    );
  }
}

/// Shown when the share sheet could not be opened.
const String kReceiptShareFailedMessage =
    'The e-Receipt could not be shared. Download the PDF and share it from '
    'your files instead.';

/// Shown when the print dialog could not be opened.
const String kReceiptPrintFailedMessage =
    'The e-Receipt could not be sent to a printer. Download the PDF and print '
    'it from your files instead.';

/// Download, Share and Print. All three wait for the PDF; while one runs the
/// others are disabled so the client cannot open two sheets at once.
class _ReceiptActionsBar extends StatelessWidget {
  const _ReceiptActionsBar({
    required this.busy,
    required this.onDownload,
    required this.onShare,
    required this.onPrint,
  });

  final _ReceiptBusy busy;
  final VoidCallback? onDownload;
  final void Function(Rect? origin)? onShare;
  final VoidCallback? onPrint;

  @override
  Widget build(BuildContext context) {
    final idle = busy == _ReceiptBusy.none;
    final share = onShare;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        AppButton(
          onPressed: idle ? onDownload : null,
          isLoading: busy == _ReceiptBusy.saving,
          icon: Icons.download_outlined,
          child: const AppText(AppString.downloadPdf),
        ),
        const SizedBox(height: AppSpacing.s12),
        Row(
          children: [
            Expanded(
              child: Builder(
                builder: (buttonContext) => AppButton(
                  isSecondary: true,
                  onPressed: idle && share != null
                      ? () => share(originOf(buttonContext))
                      : null,
                  isLoading: busy == _ReceiptBusy.sharing,
                  icon: Icons.share_outlined,
                  child: const AppText(AppString.share),
                ),
              ),
            ),
            const SizedBox(width: AppSpacing.s12),
            Expanded(
              child: AppButton(
                isSecondary: true,
                onPressed: idle ? onPrint : null,
                isLoading: busy == _ReceiptBusy.printing,
                icon: Icons.print_outlined,
                child: const AppText(AppString.print),
              ),
            ),
          ],
        ),
      ],
    );
  }
}

/// The receipt number, the transaction number when known, and the Demo
/// marker for a simulated payment.
class _ReceiptHeading extends StatelessWidget {
  const _ReceiptHeading({required this.args});

  final ReceiptArgs args;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final transaction = args.transactionNumber;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            Expanded(
              child: Text(
                args.receiptNumber,
                style: theme.textTheme.titleMedium?.copyWith(
                  fontWeight: FontWeight.w700,
                ),
              ),
            ),
            if (args.isSimulated) const DemoMarker(),
          ],
        ),
        if (transaction != null)
          Text(
            context.l10n.transactionNumber2(transaction),
            style: theme.textTheme.bodySmall?.copyWith(
              color: theme.colorScheme.onSurfaceVariant,
            ),
          ),
      ],
    );
  }
}
