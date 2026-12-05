import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/navigation/app_router.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/verification/presentation/providers/verification_providers.dart';
import 'package:mobile/features/verification/presentation/screens/verification_screen.dart';
import 'package:mobile/shared/widgets/app_button.dart';
import 'package:mobile/shared/widgets/app_form.dart';
import 'package:mobile/shared/layout/app_layout.dart';
import 'package:mobile/shared/widgets/app_text.dart';

/// Checks a document by the number printed on it and the 8-character code
/// beside it, for when its QR code cannot be scanned.
class VerifyByNumberScreen extends StatefulWidget {
  const VerifyByNumberScreen({super.key});

  /// The code printed beside a document's number has this many characters.
  static const int codeLength = 8;

  /// The server's rule for a printed document number, after upper-casing.
  static final RegExp numberPattern = RegExp(r'^[A-Z0-9][A-Z0-9-]{4,99}$');

  /// The server's rule for the code: 8 letters, digits, "-" or "_".
  static final RegExp codePattern = RegExp(r'^[A-Za-z0-9_-]{8}$');

  /// A number as typed or pasted, ready to check and send: trimmed, in
  /// capitals, with look-alike dashes from PDFs and chats made plain "-".
  static String cleanNumber(String value) => value
      .trim()
      .toUpperCase()
      .replaceAll(RegExp('[\u2010-\u2015\u2212]'), '-');

  @override
  State<VerifyByNumberScreen> createState() => _VerifyByNumberScreenState();
}

class _VerifyByNumberScreenState extends State<VerifyByNumberScreen> {
  final _formKey = GlobalKey<FormState>();
  final _number = TextEditingController();
  final _code = TextEditingController();

  @override
  void dispose() {
    _number.dispose();
    _code.dispose();
    super.dispose();
  }

  void _check() {
    if (!AppForm.validateAndReveal(_formKey)) return;
    context.push(
      AppRoutes.verification,
      extra: VerificationArgs(
        request: typedRequest(
          documentNumber: VerifyByNumberScreen.cleanNumber(_number.text),
          code: _code.text.trim(),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Scaffold(
      appBar: AppBar(title: const AppText(AppString.typeTheCode)),
      body: SafeArea(
        child: SingleChildScrollView(
          padding: contentPadding(context, vertical: AppSpacing.s24),
          child: AppForm(
            formKey: _formKey,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                AppText(
                  AppString.enterTheDocumentNumberAndThe,
                  style: theme.textTheme.bodyMedium,
                ),
                const SizedBox(height: AppSpacing.s16),
                TextFormField(
                  controller: _number,
                  textInputAction: TextInputAction.next,
                  autocorrect: false,
                  decoration: const InputDecoration(
                    labelText: 'Document number',
                    border: OutlineInputBorder(),
                  ),
                  textCapitalization: TextCapitalization.characters,
                  validator: (value) {
                    final number = VerifyByNumberScreen.cleanNumber(
                      value ?? '',
                    );
                    if (number.isEmpty) return 'Enter the document number.';
                    if (!VerifyByNumberScreen.numberPattern.hasMatch(number)) {
                      return 'Enter the number as printed, like '
                          'ICV-MNL-2026-000010.';
                    }
                    return null;
                  },
                ),
                const SizedBox(height: AppSpacing.s16),
                TextFormField(
                  controller: _code,
                  textInputAction: TextInputAction.done,
                  autocorrect: false,
                  enableSuggestions: false,
                  maxLength: VerifyByNumberScreen.codeLength,
                  decoration: const InputDecoration(
                    labelText: 'Verification code',
                    border: OutlineInputBorder(),
                  ),
                  validator: (value) =>
                      VerifyByNumberScreen.codePattern.hasMatch(
                        (value ?? '').trim(),
                      )
                      ? null
                      : 'The code has ${VerifyByNumberScreen.codeLength} '
                            'letters or digits.',
                  onFieldSubmitted: (_) => _check(),
                ),
                const SizedBox(height: AppSpacing.s16),
                AppButton(
                  onPressed: _check,
                  child: const AppText(AppString.checkDocument),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
