import 'dart:async';

import 'package:flutter/material.dart';
import 'package:mobile/features/verification/presentation/widgets/scanner_types.dart';
import 'package:mobile_scanner/mobile_scanner.dart';
import 'package:mobile/core/theme/app_colors.dart';

/// The default [ScannerViewBuilder]: the phone's camera.
Widget buildCameraScannerView({
  required bool paused,
  required ValueChanged<String> onCode,
  required Widget Function(ScannerProblem problem, VoidCallback retry)
  problemBuilder,
}) {
  return CameraScannerView(
    paused: paused,
    onCode: onCode,
    problemBuilder: problemBuilder,
  );
}

/// A live camera that reads QR codes.
///
/// The camera, and the permission to use it, are only asked for while this
/// widget is on screen: opening the scanner is what asks, nothing before it.
///
/// While [paused] the camera is switched off completely (a result is on
/// screen). When the scanner comes back, a new camera is started from scratch,
/// which reads codes reliably again.
class CameraScannerView extends StatelessWidget {
  const CameraScannerView({
    super.key,
    required this.paused,
    required this.onCode,
    required this.problemBuilder,
  });

  final bool paused;
  final ValueChanged<String> onCode;
  final Widget Function(ScannerProblem problem, VoidCallback retry)
  problemBuilder;

  @override
  Widget build(BuildContext context) {
    if (paused) {
      return ColoredBox(color: AppColors.of(context).cameraBackground);
    }
    return _LiveCamera(onCode: onCode, problemBuilder: problemBuilder);
  }
}

class _LiveCamera extends StatefulWidget {
  const _LiveCamera({required this.onCode, required this.problemBuilder});

  final ValueChanged<String> onCode;
  final Widget Function(ScannerProblem problem, VoidCallback retry)
  problemBuilder;

  @override
  State<_LiveCamera> createState() => _LiveCameraState();
}

class _LiveCameraState extends State<_LiveCamera> {
  late final MobileScannerController _controller = MobileScannerController(
    formats: const [BarcodeFormat.qrCode],
    detectionSpeed: DetectionSpeed.noDuplicates,
  );

  @override
  void dispose() {
    unawaited(_controller.dispose());
    super.dispose();
  }

  /// Starting the camera can fail (no permission, no camera). The preview
  /// shows that through its error view, so nothing more is done here.
  Future<void> _start() async {
    try {
      await _controller.start();
    } catch (_) {}
  }

  ScannerProblem _problemOf(MobileScannerException error) {
    switch (error.errorCode) {
      case MobileScannerErrorCode.permissionDenied:
        return ScannerProblem.permissionDenied;
      case MobileScannerErrorCode.unsupported:
        return ScannerProblem.unsupported;
      default:
        return ScannerProblem.other;
    }
  }

  @override
  Widget build(BuildContext context) {
    return MobileScanner(
      controller: _controller,
      fit: BoxFit.cover,
      onDetect: (capture) {
        for (final barcode in capture.barcodes) {
          final value = barcode.rawValue;
          if (value != null && value.trim().isNotEmpty) {
            widget.onCode(value);
            return;
          }
        }
      },
      errorBuilder: (context, error) =>
          widget.problemBuilder(_problemOf(error), () => unawaited(_start())),
    );
  }
}
