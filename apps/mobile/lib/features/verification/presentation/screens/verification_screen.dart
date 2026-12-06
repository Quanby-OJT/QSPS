import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/theme/app_colors.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/bookings/data/booking_format.dart';
import 'package:mobile/features/bookings/data/manila_time.dart';
import 'package:mobile/features/bookings/presentation/widgets/wizard_common.dart';
import 'package:mobile/features/history/data/history_labels.dart';
import 'package:mobile/features/history/presentation/widgets/history_widgets.dart';
import 'package:mobile/features/payments/presentation/widgets/payment_brand.dart';
import 'package:mobile/features/verification/data/verification_models.dart';
import 'package:mobile/features/verification/presentation/providers/verification_providers.dart';
import 'package:mobile/shared/widgets/app_button.dart';
import 'package:mobile/shared/widgets/app_card.dart';
import 'package:mobile/shared/widgets/app_states.dart';
import 'package:mobile/shared/layout/app_layout.dart';
import 'package:mobile/shared/widgets/app_text.dart';

/// What the verification screen needs to open.
class VerificationArgs {
  const VerificationArgs({required this.request});

  final VerifyRequest request;
}

/// The answer to "is this document genuine?" for a scanned or typed code.
class VerificationScreen extends ConsumerWidget {
  const VerificationScreen({super.key, required this.args});

  final VerificationArgs args;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final result = ref.watch(verificationProvider(args.request));

    Widget failed(String message) => SingleChildScrollView(
      padding: contentPadding(context, vertical: AppSpacing.s24),
      child: LoadFailedView(
        message: message,
        onRetry: () => ref.invalidate(verificationProvider(args.request)),
      ),
    );

    return Scaffold(
      appBar: AppBar(title: const AppText(AppString.verification)),
      body: SafeArea(
        child: result.when(
          // Laid out like the answer: a status banner, then a detail card.
          loading: () => AppSkeletonList(
            semanticLabel: 'Checking the document',
            itemCount: 1,
            header: const SkeletonCardFrame(
              child: Row(
                children: [
                  AppSkeleton.circle(size: 40),
                  SizedBox(width: AppSpacing.s12),
                  Expanded(child: AppSkeleton(height: 18)),
                ],
              ),
            ),
            itemBuilder: (_, _) =>
                const SkeletonCard(lines: 5, showChip: false),
          ),
          error: (_, _) => failed('Something went wrong. Please try again.'),
          data: (lookup) {
            final outcome = lookup.data;
            if (outcome == null) {
              return failed(
                lookup.failure ?? 'Something went wrong. Please try again.',
              );
            }
            return SingleChildScrollView(
              padding: contentPadding(context, vertical: AppSpacing.s24),
              child: switch (outcome) {
                Verified(:final document) => _VerifiedView(document: document),
                ReceiptVerified(:final receipt) => _ReceiptView(
                  receipt: receipt,
                ),
                NotVerifiable(:final message, :final title) =>
                  _NotVerifiableView(title: title, message: message),
              },
            );
          },
        ),
      ),
    );
  }
}

class _NotVerifiableView extends StatelessWidget {
  const _NotVerifiableView({required this.title, required this.message});

  final String title;
  final String message;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Icon(Icons.help_outline, size: 56, color: theme.colorScheme.error),
        const SizedBox(height: AppSpacing.s12),
        Text(
          title,
          textAlign: TextAlign.center,
          style: theme.textTheme.titleLarge?.copyWith(
            fontWeight: FontWeight.w700,
          ),
        ),
        const SizedBox(height: AppSpacing.s8),
        Text(
          message,
          textAlign: TextAlign.center,
          style: theme.textTheme.bodyMedium,
        ),
        const SizedBox(height: AppSpacing.s24),
        AppButton(
          onPressed: () => context.pop(),
          child: const AppText(AppString.tryAgain),
        ),
      ],
    );
  }
}

class _VerifiedView extends StatelessWidget {
  const _VerifiedView({required this.document});

  final DocumentVerification document;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final validUntil = document.validUntil;
    final changedAt = document.statusChangedAt;
    final outcome = document.analysisOutcome;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        _StatusBanner(document: document),
        const SizedBox(height: AppSpacing.s16),
        Text(
          document.documentTitle,
          style: theme.textTheme.titleLarge?.copyWith(
            fontWeight: FontWeight.w700,
          ),
        ),
        const SizedBox(height: AppSpacing.s12),
        AppCard(
          padding: const EdgeInsets.all(AppSpacing.s16),
          child: Column(
            children: [
              DetailRow(
                label: 'Document number',
                value: document.documentNumber,
              ),
              DetailRow(label: 'Issued to', value: document.holderName),
              DetailRow(label: 'Issued at', value: document.issuingLocation),
              DetailRow(
                label: 'Issued on',
                value: dateLabel(manilaDateKey(document.issuedAt)),
              ),
              if (validUntil != null)
                DetailRow(label: 'Valid until', value: dateLabel(validUntil)),
              if (changedAt != null)
                DetailRow(
                  label: 'Status changed on',
                  value: dateLabel(manilaDateKey(changedAt)),
                ),
              if (outcome != null)
                DetailRow(
                  label: 'Analysis result',
                  value: outcome == 'pass' ? 'Passed' : 'Did not pass',
                ),
            ],
          ),
        ),
        const SizedBox(height: AppSpacing.s8),
        AppText(
          AppString.theHolderSNameIsPartly,
          style: theme.textTheme.bodySmall?.copyWith(
            color: theme.colorScheme.onSurfaceVariant,
          ),
        ),
        const SizedBox(height: AppSpacing.s24),
        AppButton(
          onPressed: () => context.pop(),
          child: const AppText(AppString.scanAnotherDocument),
        ),
      ],
    );
  }
}

class _ReceiptView extends StatelessWidget {
  const _ReceiptView({required this.receipt});

  final ReceiptVerification receipt;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        _Banner(
          tone: receipt.isValid ? StatusTone.good : StatusTone.waiting,
          icon: receipt.isValid
              ? Icons.verified_outlined
              : Icons.history_toggle_off,
          headline: receipt.isValid ? 'Valid e-Receipt' : 'Refunded e-Receipt',
          detail: receipt.isValid
              ? 'This receipt was issued by the Bureau of Quarantine.'
              : 'The payment for this receipt was refunded.',
        ),
        if (receipt.isSimulated) ...[
          const SizedBox(height: AppSpacing.s12),
          const Align(alignment: Alignment.centerLeft, child: DemoMarker()),
          const SizedBox(height: AppSpacing.s4),
          AppText(
            AppString.thisIsADemoReceiptNo,
            style: theme.textTheme.bodyMedium?.copyWith(
              fontWeight: FontWeight.w600,
            ),
          ),
        ],
        const SizedBox(height: AppSpacing.s16),
        AppCard(
          padding: const EdgeInsets.all(AppSpacing.s16),
          child: Column(
            children: [
              DetailRow(label: 'Receipt number', value: receipt.receiptNumber),
              DetailRow(
                label: 'Amount',
                value: formatPesos(receipt.amountCentavos),
              ),
              DetailRow(
                label: 'Issued on',
                value: dateLabel(manilaDateKey(receipt.issuedAt)),
              ),
            ],
          ),
        ),
        const SizedBox(height: AppSpacing.s8),
        AppText(
          AppString.anEReceiptCarriesNoPersonal,
          style: theme.textTheme.bodySmall?.copyWith(
            color: theme.colorScheme.onSurfaceVariant,
          ),
        ),
        const SizedBox(height: AppSpacing.s24),
        AppButton(
          onPressed: () => context.pop(),
          child: const AppText(AppString.scanAnotherCode),
        ),
      ],
    );
  }
}

class _StatusBanner extends StatelessWidget {
  const _StatusBanner({required this.document});

  final DocumentVerification document;

  @override
  Widget build(BuildContext context) {
    final tone = documentTone(document.status);
    final (
      StatusTone bannerTone,
      IconData icon,
      String headline,
    ) = switch (tone) {
      StatusTone.good => (
        StatusTone.good,
        Icons.verified_outlined,
        'Valid document',
      ),
      StatusTone.bad => (
        StatusTone.bad,
        Icons.gpp_bad_outlined,
        document.status == 'expired' ? 'Expired document' : 'Revoked document',
      ),
      _ => (
        StatusTone.waiting,
        Icons.history_toggle_off,
        'Not the current document',
      ),
    };
    return _Banner(
      tone: bannerTone,
      icon: icon,
      headline: headline,
      detail: documentStatusLabel(document.status),
    );
  }
}

class _Banner extends StatelessWidget {
  const _Banner({
    required this.tone,
    required this.icon,
    required this.headline,
    required this.detail,
  });

  /// Status colours from the theme (AA contrast in light and dark).
  final StatusTone tone;
  final IconData icon;
  final String headline;
  final String detail;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = AppColors.of(context).tone(tone);
    final color = colors.foreground;
    return Semantics(
      liveRegion: true,
      child: Container(
        padding: const EdgeInsets.all(AppSpacing.s16),
        decoration: BoxDecoration(
          color: colors.background,
          borderRadius: AppRadii.mediumRadius,
          border: Border.all(color: colors.solid.withValues(alpha: 0.5)),
        ),
        child: Row(
          children: [
            Icon(icon, color: color, size: AppSizes.iconLarge - 8),
            const SizedBox(width: AppSpacing.s12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    headline,
                    style: theme.textTheme.titleMedium?.copyWith(
                      color: color,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                  Text(
                    detail,
                    style: theme.textTheme.bodyMedium?.copyWith(color: color),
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
