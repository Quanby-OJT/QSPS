import 'package:flutter/material.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/shared/widgets/app_button.dart';
import 'package:mobile/shared/widgets/app_dialog.dart';
import 'package:mobile/shared/widgets/app_text_field.dart';
import 'package:mobile/shared/widgets/app_form.dart';

/// Asks for the account password again before a security change, in the
/// app's one dialog style. Resolves to the password, or null when the user
/// cancels.
///
/// The password is only handed back; the caller sends it with the change, so
/// the server is the one that checks it.
Future<String?> askForPassword(
  BuildContext context, {
  required String title,
  required String message,
  required String confirmLabel,
  bool destructive = false,
}) async {
  String? password;
  await AppDialog.info(
    context,
    title: title,
    icon: Icons.lock_outline,
    closeLabel: 'Cancel',
    content: PasswordPromptForm(
      message: message,
      confirmLabel: confirmLabel,
      destructive: destructive,
      onConfirmed: (value) => password = value,
    ),
  );
  return password;
}

/// The body of [askForPassword]: a short explanation, the password field and
/// the confirm button. Public for tests.
class PasswordPromptForm extends StatefulWidget {
  const PasswordPromptForm({
    super.key,
    required this.message,
    required this.confirmLabel,
    required this.onConfirmed,
    this.destructive = false,
  });

  final String message;
  final String confirmLabel;
  final bool destructive;
  final ValueChanged<String> onConfirmed;

  @override
  State<PasswordPromptForm> createState() => _PasswordPromptFormState();
}

class _PasswordPromptFormState extends State<PasswordPromptForm> {
  final _formKey = GlobalKey<FormState>();
  final _controller = TextEditingController();
  bool _obscured = true;

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  void _submit() {
    if (!AppForm.validateAndReveal(_formKey)) return;
    widget.onConfirmed(_controller.text);
    Navigator.of(context).pop();
  }

  @override
  Widget build(BuildContext context) {
    return AppForm(
      formKey: _formKey,
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(widget.message),
          const SizedBox(height: AppSpacing.s16),
          AppTextField(
            controller: _controller,
            labelText: 'Password',
            obscureText: _obscured,
            autofocus: true,
            keyboardType: TextInputType.visiblePassword,
            textInputAction: TextInputAction.done,
            autofillHints: const [AutofillHints.password],
            prefixIcon: const Icon(Icons.lock_outline),
            suffixIcon: IconButton(
              tooltip: _obscured ? 'Show password' : 'Hide password',
              icon: Icon(
                _obscured
                    ? Icons.visibility_outlined
                    : Icons.visibility_off_outlined,
              ),
              onPressed: () => setState(() => _obscured = !_obscured),
            ),
            validator: (value) =>
                (value ?? '').isEmpty ? 'Enter your password' : null,
            onFieldSubmitted: (_) => _submit(),
          ),
          const SizedBox(height: AppSpacing.s24),
          AppButton(
            onPressed: _submit,
            isDestructive: widget.destructive,
            child: Text(widget.confirmLabel),
          ),
        ],
      ),
    );
  }
}
