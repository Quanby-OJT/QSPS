import 'package:flutter/material.dart';

import 'option_d_home.dart';

/// Runs only the Option D prototype, with no API, storage or Firebase set up:
///   flutter run -t lib/dev/option_d/main_option_d.dart
void main() => runApp(const MaterialApp(debugShowCheckedModeBanner: false, home: OptionDHome()));
