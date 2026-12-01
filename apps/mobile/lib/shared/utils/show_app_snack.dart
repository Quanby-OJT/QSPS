import 'package:awesome_snackbar_content/awesome_snackbar_content.dart';
import 'package:flutter/material.dart';

/// Shows the app's floating success / failure message.
///
/// The same snackbar the auth screens build by hand, in one place for the
/// screens added since.
void showAppSnack(
  BuildContext context, {
  required String title,
  required String message,
  required ContentType type,
}) {
  ScaffoldMessenger.of(context)
    ..hideCurrentSnackBar()
    ..showSnackBar(
      SnackBar(
        elevation: 0,
        behavior: SnackBarBehavior.floating,
        backgroundColor: Colors.transparent,
        content: AwesomeSnackbarContent(
          title: title,
          message: message,
          contentType: type,
        ),
      ),
    );
}
