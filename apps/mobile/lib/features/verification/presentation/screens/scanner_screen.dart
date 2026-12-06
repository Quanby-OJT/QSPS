import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/navigation/app_router.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/verification/presentation/providers/verification_providers.dart';
import 'package:mobile/features/verification/presentation/screens/verification_screen.dart';
import 'package:mobile/features/verification/presentation/widgets/scanner_types.dart';
import 'package:mobile/shared/widgets/app_button.dart';
import 'package:mobile/core/theme/app_colors.dart';
import 'package:mobile/shared/layout/app_layout.dart';
import 'package:mobile/shared/widgets/app_text.dart';

/// Scans the QR code on a Bureau of Quarantine document and shows whether the
/// document is genuine.
///
/// The camera starts, and the phone asks for permission to use it, only when
/// this screen opens.
class ScannerScreen extends ConsumerStatefulWidget {
  const ScannerScreen({super.key});

  /// After coming back from a result, the same code is still in front of the
  /// camera. It is ignored for this long so the result does not reopen.
  static const Duration cooldown = Duration(seconds: 2);

  @override
  ConsumerState<ScannerScreen> createState() => _ScannerScreenState();
}

class _ScannerScreenState extends ConsumerState<ScannerScreen> {
  bool _paused = false;
  DateTime? _ignoreUntil;

  /// True while the camera cannot be used. The scan frame and its help line
  /// are hidden then, so they do not draw over the explanation.
  final ValueNotifier<bool> _cameraProblem = ValueNotifier(false);

  @override
  void dispose() {
    _cameraProblem.dispose();
    super.dispose();
  }

  void _markCameraProblem(bool value) {
    if (_cameraProblem.value == value) return;
    // Called while the camera view is being built, so change it after the frame.
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) _cameraProblem.value = value;
    });
  }

  Future<void> _onCode(String raw) async {
    final code = raw.trim();
    if (_paused || code.isEmpty) return;
    final now = ref.read(scannerClockProvider);
    final ignoreUntil = _ignoreUntil;
    if (ignoreUntil != null && now().isBefore(ignoreUntil)) return;

    setState(() => _paused = true);
    unawaited(HapticFeedback.mediumImpact());
    await context.push(
      AppRoutes.verification,
      extra: VerificationArgs(request: scannedRequest(code)),
    );
    if (!mounted) return;
    _ignoreUntil = now().add(ScannerScreen.cooldown);
    _cameraProblem.value = false;
    setState(() => _paused = false);
  }

  Future<void> _typeInstead() async {
    setState(() => _paused = true);
    await context.push(AppRoutes.verifyByNumber);
    if (!mounted) return;
    _cameraProblem.value = false;
    setState(() => _paused = false);
  }

  @override
  Widget build(BuildContext context) {
    final buildScanner = ref.watch(scannerViewBuilderProvider);
    return Scaffold(
      appBar: AppBar(
        title: const AppText(AppString.verifyADocument),
        actions: [
          IconButton(
            tooltip: 'Type the code instead',
            onPressed: _typeInstead,
            icon: const Icon(Icons.keyboard_outlined),
          ),
        ],
      ),
      backgroundColor: AppColors.of(context).cameraBackground,
      body: Stack(
        fit: StackFit.expand,
        children: [
          buildScanner(
            paused: _paused,
            onCode: _onCode,
            problemBuilder: (problem, retry) {
              _markCameraProblem(true);
              return _ProblemView(
                problem: problem,
                onRetry: () {
                  _cameraProblem.value = false;
                  retry();
                },
                onTypeInstead: _typeInstead,
              );
            },
          ),
          ValueListenableBuilder<bool>(
            valueListenable: _cameraProblem,
            builder: (context, problem, _) => problem
                ? const SizedBox.shrink()
                : const IgnorePointer(child: _ScanFrame()),
          ),
        ],
      ),
    );
  }
}

/// A square in the middle of the camera and a line of help under it.
class _ScanFrame extends StatelessWidget {
  const _ScanFrame();

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = AppColors.of(context);
    return Column(
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        Container(
          width: 240,
          height: 240,
          decoration: BoxDecoration(
            borderRadius: AppRadii.mediumRadius,
            border: Border.all(color: colors.onCamera, width: 3),
          ),
        ),
        const SizedBox(height: AppSpacing.s16),
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: AppSpacing.s24),
          child: AppText(
            AppString.pointTheCameraAtTheQr,
            textAlign: TextAlign.center,
            style: theme.textTheme.bodyMedium?.copyWith(
              color: colors.onCamera,
              shadows: [Shadow(blurRadius: 4, color: colors.cameraBackground)],
            ),
          ),
        ),
      ],
    );
  }
}

class _ProblemView extends StatelessWidget {
  const _ProblemView({
    required this.problem,
    required this.onRetry,
    required this.onTypeInstead,
  });

  final ScannerProblem problem;
  final VoidCallback onRetry;
  final VoidCallback onTypeInstead;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final (String title, String message) = switch (problem) {
      ScannerProblem.permissionDenied => (
        'Camera access is off',
        'To scan a QR code, allow camera access for QSPS in your phone\'s '
            'Settings, then try again. You can also type the document number '
            'and code instead.',
      ),
      ScannerProblem.unsupported => (
        'This phone cannot scan QR codes',
        'You can type the document number and code instead.',
      ),
      ScannerProblem.other => (
        'The camera could not start',
        'Close other apps that use the camera and try again, or type the '
            'document number and code instead.',
      ),
    };
    return ColoredBox(
      color: theme.colorScheme.surface,
      child: Center(
        child: SingleChildScrollView(
          padding: contentPadding(context, vertical: AppSpacing.s24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Icon(
                Icons.no_photography_outlined,
                size: 48,
                color: theme.colorScheme.onSurfaceVariant,
              ),
              const SizedBox(height: AppSpacing.s12),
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
                style: theme.textTheme.bodyMedium,
              ),
              const SizedBox(height: AppSpacing.s24),
              if (problem != ScannerProblem.unsupported) ...[
                AppButton(
                  onPressed: onRetry,
                  child: const AppText(AppString.tryAgain),
                ),
                const SizedBox(height: AppSpacing.s8),
              ],
              AppButton(
                onPressed: onTypeInstead,
                isSecondary: true,
                child: const AppText(AppString.typeTheCodeInstead),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
