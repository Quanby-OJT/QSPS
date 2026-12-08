import 'package:flutter/material.dart';

import 'gallery.dart';

/// Runs only the redesign prototypes, with no API, storage or Firebase set up:
///   flutter run -t lib/dev/redesign/main_redesign.dart
void main() => runApp(const MaterialApp(debugShowCheckedModeBanner: false, home: RedesignGallery()));
