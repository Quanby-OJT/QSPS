import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/navigation/app_router.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/verification/presentation/providers/verification_providers.dart';
import 'package:mobile/features/verification/presentation/screens/verification_screen.dart';
import 'package:mobile/shared/widgets/app_button.dart';

/// Checks a document by the number printed on it and the 8-character code
/// beside it, for when its QR code cannot be scanned.
class VerifyByNumberScreen extends StatefulWidget {
  const VerifyByNumberScreen({super.key});

  /// The code printed beside a document's number has this many characters.
  static const int codeLength = 8;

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
    if (!(_formKey.currentState?.validate() ?? false)) return;
    context.push(
      AppRoutes.verification,
      extra: VerificationArgs(
        request: typedRequest(
          documentNumber: _number.text.trim(),
          code: _code.text.trim(),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Scaffold(
      appBar: AppBar(title: const Text('Type the code')),
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(AppSpacing.s24),
          child: Form(
            key: _formKey,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(
                  'Enter the document number and the verification code printed '
                  'on the document.',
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
                  validator: (value) => (value ?? '').trim().isEmpty
                      ? 'Enter the document number.'
                      : null,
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
                      (value ?? '').trim().length ==
                          VerifyByNumberScreen.codeLength
                      ? null
                      : 'The code has ${VerifyByNumberScreen.codeLength} '
                            'characters.',
                  onFieldSubmitted: (_) => _check(),
                ),
                const SizedBox(height: AppSpacing.s16),
                AppButton(
                  onPressed: _check,
                  child: const Text('Check document'),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
