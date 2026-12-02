import 'package:flutter/widgets.dart';

/// Why the camera cannot be used.
enum ScannerProblem { permissionDenied, unsupported, other }

/// Draws the live camera. [onCode] gets the text of each QR code it reads;
/// while [paused] it reads nothing. [problemBuilder] draws what is shown when
/// the camera cannot be used, and gets a way to try the camera again.
typedef ScannerViewBuilder =
    Widget Function({
      required bool paused,
      required ValueChanged<String> onCode,
      required Widget Function(ScannerProblem problem, VoidCallback retry)
      problemBuilder,
    });
