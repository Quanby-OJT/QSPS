import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/navigation/app_router.dart';
import 'package:mobile/core/network/network_status.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/core/widgets/offline_banner.dart';
import 'package:mobile/features/bookings/data/booking_format.dart';
import 'package:mobile/features/bookings/data/booking_models.dart';
import 'package:mobile/features/bookings/data/manila_time.dart';
import 'package:mobile/features/bookings/presentation/widgets/cancel_and_refund_button.dart';
import 'package:mobile/features/bookings/presentation/widgets/cancel_booking_button.dart';
import 'package:mobile/features/bookings/presentation/widgets/reschedule_launcher.dart';
import 'package:mobile/features/bookings/presentation/widgets/wizard_common.dart';
import 'package:mobile/features/history/data/history_labels.dart';
import 'package:mobile/features/history/data/history_models.dart';
import 'package:mobile/features/history/data/history_service.dart';
import 'package:mobile/features/history/presentation/providers/history_providers.dart';
import 'package:mobile/features/history/presentation/screens/document_screen.dart';
import 'package:mobile/features/history/presentation/widgets/booking_qr_card.dart';
import 'package:mobile/features/history/presentation/widgets/history_widgets.dart';
import 'package:mobile/features/payments/presentation/providers/pay_controller.dart';
import 'package:mobile/features/payments/presentation/screens/receipt_screen.dart';
import 'package:mobile/shared/widgets/app_button.dart';
import 'package:mobile/shared/widgets/app_card.dart';
import 'package:mobile/shared/widgets/app_states.dart';
import 'package:mobile/shared/widgets/app_text.dart';

/// One booking: its QR code, Services, payment, e-Receipt and documents.
class TransactionDetailScreen extends ConsumerStatefulWidget {
  const TransactionDetailScreen({super.key, required this.bookingId});

  final int bookingId;

  @override
  ConsumerState<TransactionDetailScreen> createState() =>
      _TransactionDetailScreenState();
}

class _TransactionDetailScreenState
    extends ConsumerState<TransactionDetailScreen> {
  Future<void> _refresh() async {
    ref.invalidate(bookingDetailProvider(widget.bookingId));
    await ref.read(bookingDetailProvider(widget.bookingId).future);
  }

  /// Opens the payment screens, then reloads: the booking may be paid by now.
  Future<void> _pay(BookingSummary booking) async {
    await context.push(
      AppRoutes.pay,
      extra: PayArgs(
        bookingId: booking.id,
        referenceNumber: booking.referenceNumber,
        holdExpiresAt: booking.holdExpiresAt,
      ),
    );
    if (!mounted) return;
    ref.invalidate(bookingDetailProvider(widget.bookingId));
    ref.invalidate(myBookingsProvider);
  }

  @override
  Widget build(BuildContext context) {
    final detail = ref.watch(bookingDetailProvider(widget.bookingId));

    Widget failed(String message) => RefreshableList(
      onRefresh: _refresh,
      children: [
        LoadFailedView(
          message: message,
          onRetry: () =>
              ref.invalidate(bookingDetailProvider(widget.bookingId)),
        ),
      ],
    );

    return Scaffold(
      appBar: AppBar(title: const AppText(AppString.booking)),
      body: SafeArea(
        child: detail.when(
          // Laid out like the loaded page: QR card, then detail cards.
          loading: () => AppSkeletonList(
            semanticLabel: 'Loading your booking',
            itemCount: 2,
            header: const _QrCardSkeleton(),
            itemBuilder: (_, _) =>
                const SkeletonCard(lines: 4, showChip: false),
          ),
          error: (_, _) => failed('Something went wrong. Please try again.'),
          data: (lookup) {
            final result = lookup.data;
            if (result == null) {
              return failed(
                lookup.failure ?? 'Something went wrong. Please try again.',
              );
            }
            return RefreshableList(
              onRefresh: _refresh,
              children: _content(context, result),
            );
          },
        ),
      ),
    );
  }

  List<Widget> _content(BuildContext context, HistoryResult<BookingDetail> r) {
    final theme = Theme.of(context);
    final detail = r.value;
    final booking = detail.summary;
    final hold = booking.holdExpiresAt;
    final canPayNow =
        booking.status == 'pending_payment' &&
        !booking.payOnsite &&
        !r.fromCache &&
        (hold == null || hold.isAfter(DateTime.now()));
    // Read-only offline (R023): a fresh page whose connection then drops
    // keeps its actions in view, disabled, with a note.
    final offline = ref.watch(isOfflineProvider);
    final cancelRefund = detail.clientCancelRefund;
    final canCancelForRefund =
        booking.status == 'paid' &&
        cancelRefund != null &&
        cancelRefund.allowed;
    final hasActions =
        booking.status == 'pending_payment' ||
        canCancelForRefund ||
        _reschedulable(booking).isNotEmpty;

    return [
      if (r.fromCache) ...[
        SavedCopyNotice(savedAt: r.cachedAt!),
        const SizedBox(height: AppSpacing.s12),
      ],
      BookingQrCard(
        referenceNumber: booking.referenceNumber,
        status: booking.status,
      ),
      const SizedBox(height: AppSpacing.s16),
      Align(
        alignment: Alignment.center,
        child: StatusChip(
          label: bookingStatusLabel(booking.status),
          tone: bookingTone(booking.status),
        ),
      ),
      if (booking.refundInProgress && booking.status != 'refund_requested') ...[
        const SizedBox(height: AppSpacing.s8),
        const Align(
          alignment: Alignment.center,
          child: StatusChip(
            label: 'Refund in progress',
            tone: StatusTone.waiting,
          ),
        ),
      ],
      if (detail.refund != null) ...[
        const SizedBox(height: AppSpacing.s12),
        Text(
          _refundLine(detail.refund!),
          key: const ValueKey('booking-refund-status'),
          textAlign: TextAlign.center,
          style: theme.textTheme.bodyMedium,
        ),
      ],
      // RON-299: a paid booking may be cancelled for a refund up to the
      // notice the policy sets; closer than that, the client contacts BOQ.
      if (booking.status == 'paid' && cancelRefund != null && !r.fromCache) ...[
        const SizedBox(height: AppSpacing.s12),
        if (cancelRefund.allowed) ...[
          CancelAndRefundButton(
            bookingId: booking.id,
            referenceNumber: booking.referenceNumber,
            refundCentavos: cancelRefund.refundCentavos,
          ),
          Text(
            context.l10n.cancelRefundNotice(cancelRefund.minHoursBefore),
            textAlign: TextAlign.center,
            style: theme.textTheme.bodySmall,
          ),
          const OfflineActionNote(),
        ] else
          Text(
            context.l10n.cancelRefundContactBoq(cancelRefund.minHoursBefore),
            key: const ValueKey('cancel-refund-contact-boq'),
            textAlign: TextAlign.center,
            style: theme.textTheme.bodyMedium,
          ),
      ],
      if (booking.status == 'pending_payment') ...[
        const SizedBox(height: AppSpacing.s12),
        if (booking.payOnsite)
          AppText(
            AppString.youChoseToPayAtThe,
            textAlign: TextAlign.center,
            style: theme.textTheme.bodyMedium,
          )
        else if (hold != null)
          Text(
            context.l10n.payByOrTheBookingIs2(deadlineLabel(hold)),
            textAlign: TextAlign.center,
            style: theme.textTheme.bodyMedium,
          ),
        if (canPayNow) ...[
          const SizedBox(height: AppSpacing.s12),
          AppButton(
            onPressed: offline ? null : () => _pay(booking),
            child: const AppText(AppString.payNow),
          ),
        ],
        // Only an unpaid booking can be cancelled from the app; a paid one
        // can be rescheduled below instead. Never from a saved copy.
        if (!r.fromCache) ...[
          const SizedBox(height: AppSpacing.s4),
          CancelBookingButton(
            bookingId: booking.id,
            referenceNumber: booking.referenceNumber,
          ),
          const OfflineActionNote(),
        ],
      ],
      // A saved copy offers no Pay, Cancel or Reschedule; say why.
      if (r.fromCache && hasActions)
        OfflineActionNote(
          show: true,
          message: context.l10n.offlineSavedBookingActions,
        ),
      const SectionTitle('Services'),
      AppCard(
        padding: const EdgeInsets.all(AppSpacing.s16),
        child: BookingFeeLines(
          lines: [
            for (final item in booking.items)
              FeeLine(
                serviceName: item.serviceName,
                detail:
                    '${slotDetail(item.locationName, item.startsAt, item.endsAt)}'
                    ' · ${itemStatusLabel(item.status)}',
                feeCentavos: item.feeCentavos,
              ),
          ],
          totalCentavos: booking.totalCentavos,
        ),
      ),
      if (!r.fromCache && _reschedulable(booking).isNotEmpty)
        ..._reschedule(booking),
      if (detail.payment != null) ..._payment(detail.payment!, booking),
      if (detail.receipt != null) ..._receipt(context, detail.receipt!),
      if (detail.documents.isNotEmpty) ..._documents(detail.documents),
    ];
  }

  /// RON-299: one line on where the refund stands.
  String _refundLine(BookingRefundInfo refund) {
    final amount = formatPesos(refund.amountCentavos);
    switch (refund.status) {
      case 'requested':
        return 'Refund in progress: your request for $amount is waiting for '
            'BOQ review.';
      case 'approved':
        return 'Refund in progress: BOQ approved $amount. You will be told '
            'when it has been returned.';
      case 'settled':
        return 'Refunded: $amount was returned to you.';
      default:
        final note = refund.decisionNote;
        return note == null || note.isEmpty
            ? 'Refund request not approved.'
            : 'Refund request not approved: $note';
    }
  }

  /// The items the client may still move: only on an unpaid or paid booking,
  /// and only while the item is still booked. The server has the last word
  /// (notice period, limit, open slots).
  List<BookingItem> _reschedulable(BookingSummary booking) {
    // RON-291: the policy turned client rescheduling off.
    if (!booking.clientRescheduleEnabled) return const [];
    if (booking.status != 'pending_payment' && booking.status != 'paid') {
      return const [];
    }
    return [
      for (final item in booking.items)
        if (item.isBooked) item,
    ];
  }

  /// Opens the reschedule screen for one item, then reloads this booking.
  Future<void> _openReschedule(BookingSummary summary, BookingItem item) async {
    final booking = Booking(
      id: summary.id,
      referenceNumber: summary.referenceNumber,
      status: summary.status,
      totalCentavos: summary.totalCentavos,
      holdExpiresAt: summary.holdExpiresAt,
      payOnsite: summary.payOnsite,
      clientRescheduleEnabled: summary.clientRescheduleEnabled,
      items: summary.items,
    );
    final moved = await openReschedule(context, booking, item);
    if (!mounted || moved == null) return;
    ref.invalidate(bookingDetailProvider(widget.bookingId));
    ref.invalidate(myBookingsProvider);
  }

  List<Widget> _reschedule(BookingSummary booking) {
    final offline = ref.watch(isOfflineProvider);
    return [
      const SectionTitle('Change a time'),
      AppCard(
        padding: const EdgeInsets.all(AppSpacing.s16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            for (final item in _reschedulable(booking))
              Padding(
                padding: const EdgeInsets.only(bottom: AppSpacing.s8),
                child: OutlinedButton.icon(
                  onPressed: offline
                      ? null
                      : () => _openReschedule(booking, item),
                  style: OutlinedButton.styleFrom(
                    minimumSize: const Size.fromHeight(AppSizes.minTapTarget),
                  ),
                  icon: const Icon(Icons.edit_calendar_outlined),
                  label: Text(context.l10n.reschedule2(item.serviceName)),
                ),
              ),
            const OfflineActionNote(),
          ],
        ),
      ),
    ];
  }

  List<Widget> _payment(BookingPaymentInfo payment, BookingSummary booking) {
    final paidAt = payment.paidAt;
    return [
      const SectionTitle('Payment'),
      AppCard(
        padding: const EdgeInsets.all(AppSpacing.s16),
        child: Column(
          children: [
            DetailRow(
              label: 'Paid with',
              value: payment.channelName ?? 'Online payment',
            ),
            DetailRow(
              label: 'Status',
              value: paymentStatusLabel(payment.status),
            ),
            if (paidAt != null)
              DetailRow(label: 'Paid on', value: deadlineLabel(paidAt)),
            const Divider(height: AppSpacing.s16),
            DetailRow(
              label: 'Service fees',
              value: formatPesos(booking.totalCentavos),
            ),
            if (payment.convenienceFeeCentavos > 0)
              DetailRow(
                label: 'Convenience fee',
                value: formatPesos(payment.convenienceFeeCentavos),
              ),
            DetailRow(
              label: 'Total',
              value: formatPesos(payment.amountCentavos),
              bold: true,
            ),
          ],
        ),
      ),
    ];
  }

  List<Widget> _receipt(BuildContext context, BookingReceiptInfo receipt) {
    return [
      const SectionTitle('e-Receipt'),
      AppCard(
        padding: const EdgeInsets.all(AppSpacing.s16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            DetailRow(label: 'Receipt number', value: receipt.receiptNumber),
            DetailRow(label: 'Issued', value: deadlineLabel(receipt.issuedAt)),
            const SizedBox(height: AppSpacing.s12),
            AppButton(
              isSecondary: true,
              onPressed: () => context.push(
                AppRoutes.receipt,
                extra: ReceiptArgs(
                  paymentId: receipt.paymentId,
                  receiptNumber: receipt.receiptNumber,
                ),
              ),
              child: const AppText(AppString.viewEReceipt),
            ),
          ],
        ),
      ),
    ];
  }

  List<Widget> _documents(List<BookingDocumentInfo> documents) {
    return [
      const SectionTitle('Documents'),
      for (final document in documents)
        Padding(
          padding: const EdgeInsets.only(bottom: AppSpacing.s8),
          child: _DocumentRow(document: document),
        ),
    ];
  }
}

class _DocumentRow extends StatelessWidget {
  const _DocumentRow({required this.document});

  final BookingDocumentInfo document;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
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
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  documentTypeLabel(document.documentType),
                  style: theme.textTheme.bodyLarge?.copyWith(
                    fontWeight: FontWeight.w600,
                  ),
                ),
                const SizedBox(height: 2),
                Text(
                  document.documentNumber,
                  style: theme.textTheme.bodySmall?.copyWith(
                    color: theme.colorScheme.onSurfaceVariant,
                  ),
                ),
                if (validUntil != null)
                  Text(
                    context.l10n.validUntil(dateLabel(validUntil)),
                    style: theme.textTheme.bodySmall?.copyWith(
                      color: theme.colorScheme.onSurfaceVariant,
                    ),
                  ),
              ],
            ),
          ),
          const SizedBox(width: AppSpacing.s8),
          StatusChip(
            label: documentStatusLabel(document.status),
            tone: documentTone(document.status),
          ),
        ],
      ),
    );
  }
}

/// The QR card while the booking loads: a square code and two lines.
class _QrCardSkeleton extends StatelessWidget {
  const _QrCardSkeleton();

  @override
  Widget build(BuildContext context) {
    return const SkeletonCardFrame(
      child: Column(
        children: [
          AppSkeleton(width: 200, height: 200),
          SizedBox(height: AppSpacing.s16),
          AppSkeleton(width: 180, height: 18),
          SizedBox(height: AppSpacing.s8),
          AppSkeleton(width: 120),
        ],
      ),
    );
  }
}
