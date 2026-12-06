import 'package:dio/dio.dart';
import 'package:mobile/shared/widgets/app_toast.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/navigation/app_router.dart';
import 'package:mobile/features/auth/data/two_factor_repository.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/auth/presentation/utils/auth_error_message.dart';
import 'package:mobile/shared/widgets/app_button.dart';
import 'package:mobile/shared/widgets/app_text_field.dart';
import 'package:mobile/features/auth/presentation/widgets/auth_layout.dart';
import 'package:mobile/core/widgets/demo_mode_banner.dart';
import 'package:mobile/shared/widgets/app_form.dart';
import 'package:mobile/shared/widgets/app_text.dart';

/// Text for a one-time code that could not be sent. The server sends it by
/// email, or by SMS when the account chose text messages; an SMS refusal
/// (number no longer verified, too many requests, SMS down) points to the
/// other ways in.
String _sendCodeErrorMessage(Object? error) {
  if (error is DioException && error.type == DioExceptionType.badResponse) {
    final status = error.response?.statusCode;
    if (status == 400) {
      return 'A code cannot be texted because your mobile number is not '
          'verified. Use your authenticator app or a recovery code.';
    }
    if (status == 429) {
      return 'Too many code requests. Please try again in 15 minutes, or use '
          'your authenticator app.';
    }
    if (status != null && status >= 500) {
      return 'We could not send a code right now. Use your authenticator app '
          'or a recovery code.';
    }
  }
  return authErrorMessage(error);
}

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
        return 'One-time code';
      case TwoFactorMethod.recoveryCode:
        return 'Recovery code';
    }
  }

  String get _hint {
    switch (_method) {
      case TwoFactorMethod.authenticator:
        return 'Enter the 6-digit code from your authenticator app.';
      case TwoFactorMethod.emailCode:
        return 'Enter the 6-digit code we sent to your email, or by text '
            'message if you chose SMS for sign-in codes.';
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
    required AppToastType type,
  }) => AppToast.show(context, title: title, message: message, type: type);

  Future<void> _requestEmailCode() async {
    if (_sendingEmail) return;

    setState(() => _sendingEmail = true);
    try {
      await ref.read(twoFactorRepositoryProvider).sendEmailCode();
      if (!mounted) return;
      _switchTo(TwoFactorMethod.emailCode);
      _showSnack(
        title: 'Code sent',
        message:
            'Check your email, or your phone if you chose SMS for sign-in '
            'codes.',
        type: AppToastType.success,
      );
    } catch (error) {
      if (!mounted) return;
      _showSnack(
        title: 'Could not send',
        message: _sendCodeErrorMessage(error),
        type: AppToastType.error,
      );
    } finally {
      if (mounted) setState(() => _sendingEmail = false);
    }
  }

  Future<void> _handleVerify() async {
    // The keyboard's Done key can fire while a check is still running.
    if (ref.read(authStateProvider).isLoading) return;
    if (!AppForm.validateAndReveal(_formKey)) return;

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
        type: AppToastType.error,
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
            padding: AuthStyles.padding(context),
            child: AppForm(
              formKey: _formKey,
              child: Column(
                mainAxisAlignment: MainAxisAlignment.center,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  AuthHeroIcon(icon: Icons.shield_outlined),
                  const SizedBox(height: 32),
                  AppText(
                    AppString.twoStepVerification,
                    style: AuthStyles.title(theme),
                    textAlign: TextAlign.center,
                  ),
                  const SizedBox(height: 8),
                  Text(
                    _hint,
                    style: AuthStyles.subtitle(theme),
                    textAlign: TextAlign.center,
                  ),
                  // A one-time code may go by SMS; in a demo it lands in the
                  // demo SMS inbox.
                  if (_method == TwoFactorMethod.emailCode) const DemoSmsHint(),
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
                    child: const AppText(AppString.verify),
                  ),
                  const SizedBox(height: 16),
                  if (_method != TwoFactorMethod.authenticator)
                    AppTextButton(
                      onPressed: () => _switchTo(TwoFactorMethod.authenticator),
                      child: const AppText(AppString.useAuthenticatorApp),
                    ),
                  if (_method != TwoFactorMethod.recoveryCode)
                    AppTextButton(
                      onPressed: () => _switchTo(TwoFactorMethod.recoveryCode),
                      child: const AppText(AppString.useARecoveryCode),
                    ),
                  AppTextButton(
                    onPressed: _sendingEmail ? () {} : _requestEmailCode,
                    child: Text(
                      _method == TwoFactorMethod.emailCode
                          ? 'Send a new code'
                          : 'Send me a one-time code',
                    ),
                  ),
                  AppTextButton(
                    onPressed: () => context.go(AppRoutes.login),
                    child: const AppText(AppString.cancel),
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
