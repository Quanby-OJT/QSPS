import 'package:flutter/material.dart';

import 'option_c_home.dart';

/// Runs only the Option C prototype, with no API, storage or Firebase set up:
///   flutter run -t lib/dev/option_c/main_option_c.dart
void main() => runApp(const MaterialApp(debugShowCheckedModeBanner: false, home: OptionCHome()));
