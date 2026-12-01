import 'package:awesome_snackbar_content/awesome_snackbar_content.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/navigation/app_router.dart';
import 'package:mobile/features/auth/data/two_factor_repository.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/auth/presentation/utils/auth_error_message.dart';
import 'package:mobile/shared/widgets/app_button.dart';
import 'package:mobile/shared/widgets/app_text_field.dart';

/// The second step of sign-in for an account with MFA turned on (MOB-1).
///
/// Opened by the sign-in screen after the password was accepted. The server
/// admits the user only when the code is valid; until then there is no
/// session, so the router keeps this screen on the signed-out side.
class TwoFactorScreen extends ConsumerStatefulWidget {
  const TwoFactorScreen({super.key});

  @override
  ConsumerState<TwoFactorScreen> createState() => _TwoFactorScreenState();
}

class _TwoFactorScreenState extends ConsumerState<TwoFactorScreen> {
  final _formKey = GlobalKey<FormState>();
  final _codeController = TextEditingController();

  TwoFactorMethod _method = TwoFactorMethod.authenticator;
  bool _sendingEmail = false;

  @override
  void dispose() {
    _codeController.dispose();
    super.dispose();
  }

  /// Authenticator and emailed codes are 6 digits. Recovery codes are free text.
  bool get _isNumeric => _method != TwoFactorMethod.recoveryCode;

  String get _label {
    switch (_method) {
      case TwoFactorMethod.authenticator:
        return 'Authentication code';
      case TwoFactorMethod.emailCode:
        return 'Email code';
      case TwoFactorMethod.recoveryCode:
        return 'Recovery code';
    }
  }

  String get _hint {
    switch (_method) {
      case TwoFactorMethod.authenticator:
        return 'Enter the 6-digit code from your authenticator app.';
      case TwoFactorMethod.emailCode:
        return 'Enter the 6-digit code we sent to your email.';
      case TwoFactorMethod.recoveryCode:
        return 'Enter one of your saved recovery codes. Each one works only '
            'once.';
    }
  }

  String _normalized(String value) =>
      _isNumeric ? value.replaceAll(RegExp(r'\s'), '') : value.trim();

  String? _validate(String? value) {
    final code = _normalized(value ?? '');
    if (code.isEmpty) return 'Enter the code';
    if (_isNumeric && !RegExp(r'^\d{6}$').hasMatch(code)) {
      return 'Enter the 6-digit code';
    }
    return null;
  }

  void _switchTo(TwoFactorMethod method) {
    _codeController.clear();
    setState(() => _method = method);
  }

  void _showSnack({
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

  Future<void> _requestEmailCode() async {
    if (_sendingEmail) return;

    setState(() => _sendingEmail = true);
    try {
      await ref.read(twoFactorRepositoryProvider).sendEmailCode();
      if (!mounted) return;
      _switchTo(TwoFactorMethod.emailCode);
      _showSnack(
        title: 'Code sent',
        message: 'Check your email for the sign-in code.',
        type: ContentType.success,
      );
    } catch (error) {
      if (!mounted) return;
      _showSnack(
        title: 'Could not send',
        message: authErrorMessage(error),
        type: ContentType.failure,
      );
    } finally {
      if (mounted) setState(() => _sendingEmail = false);
    }
  }

  Future<void> _handleVerify() async {
    if (!_formKey.currentState!.validate()) return;

    await ref
        .read(authStateProvider.notifier)
        .verifyTwoFactor(
          code: _normalized(_codeController.text),
          method: _method,
        );

    // On success the router has already moved on to the home screen and this
    // screen is gone, so there is nothing left to show.
    if (!mounted) return;

    final authState = ref.read(authStateProvider);
    if (authState.hasError) {
      _codeController.clear();
      _showSnack(
        title: 'Verification failed',
        message: authErrorMessage(authState.error),
        type: ContentType.failure,
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final isLoading = ref.watch(authStateProvider).isLoading;

    return Scaffold(
      appBar: AppBar(forceMaterialTransparency: true),
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.symmetric(horizontal: 24),
            child: Form(
              key: _formKey,
              child: Column(
                mainAxisAlignment: MainAxisAlignment.center,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Icon(
                    Icons.shield_outlined,
                    size: 64,
                    color: theme.colorScheme.primary,
                  ),
                  const SizedBox(height: 32),
                  Text(
                    'Two-step verification',
                    style: theme.textTheme.headlineLarge?.copyWith(
                      fontWeight: FontWeight.w600,
                      color: theme.colorScheme.onSurface.withValues(alpha: 0.9),
                      letterSpacing: -0.5,
                      height: 1.1,
                    ),
                    textAlign: TextAlign.center,
                  ),
                  const SizedBox(height: 8),
                  Text(
                    _hint,
                    style: theme.textTheme.bodyLarge?.copyWith(
                      color: theme.colorScheme.onSurface.withValues(alpha: 0.6),
                      height: 1.47,
                    ),
                    textAlign: TextAlign.center,
                  ),
                  const SizedBox(height: 48),
                  AppTextField(
                    key: ValueKey(_method),
                    controller: _codeController,
                    keyboardType: _isNumeric
                        ? TextInputType.number
                        : TextInputType.text,
                    textInputAction: TextInputAction.done,
                    autofillHints: _isNumeric
                        ? const [AutofillHints.oneTimeCode]
                        : null,
                    labelText: _label,
                    prefixIcon: const Icon(Icons.pin_outlined),
                    validator: _validate,
                    onFieldSubmitted: (_) => _handleVerify(),
                  ),
                  const SizedBox(height: 32),
                  AppButton(
                    onPressed: isLoading ? null : _handleVerify,
                    isLoading: isLoading,
                    child: const Text('Verify'),
                  ),
                  const SizedBox(height: 16),
                  if (_method != TwoFactorMethod.authenticator)
                    AppTextButton(
                      onPressed: () => _switchTo(TwoFactorMethod.authenticator),
                      child: const Text('Use authenticator app'),
                    ),
                  if (_method != TwoFactorMethod.recoveryCode)
                    AppTextButton(
                      onPressed: () => _switchTo(TwoFactorMethod.recoveryCode),
                      child: const Text('Use a recovery code'),
                    ),
                  AppTextButton(
                    onPressed: _sendingEmail ? () {} : _requestEmailCode,
                    child: Text(
                      _method == TwoFactorMethod.emailCode
                          ? 'Send a new email code'
                          : 'Email me a code',
                    ),
                  ),
                  AppTextButton(
                    onPressed: () => context.go(AppRoutes.login),
                    child: const Text('Cancel'),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
