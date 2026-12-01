import 'package:awesome_snackbar_content/awesome_snackbar_content.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/constants/captcha_constants.dart';
import 'package:mobile/core/navigation/app_router.dart';
import 'package:mobile/features/auth/data/password_reset_repository.dart';
import 'package:mobile/features/auth/presentation/utils/auth_error_message.dart';
import 'package:mobile/features/auth/presentation/widgets/turnstile_captcha.dart';
import 'package:mobile/shared/widgets/app_button.dart';
import 'package:mobile/shared/widgets/app_text_field.dart';

/// Asks for an email address and sends a password-reset link (MOB-1).
///
/// The link opens the web app's reset page, where the new password is set.
class ForgotPasswordScreen extends ConsumerStatefulWidget {
  const ForgotPasswordScreen({super.key});

  @override
  ConsumerState<ForgotPasswordScreen> createState() =>
      _ForgotPasswordScreenState();
}

class _ForgotPasswordScreenState extends ConsumerState<ForgotPasswordScreen> {
  final _formKey = GlobalKey<FormState>();
  final _emailController = TextEditingController();

  /// AUTH-3: the current CAPTCHA token. A token works once, so the challenge
  /// is reloaded after every attempt.
  String? _captchaToken;
  int _captchaKey = 0;

  bool _sending = false;

  /// The address the link was sent to; set once the request went through.
  String? _sentTo;

  bool get _captchaReady =>
      !CaptchaConstants.isEnabled || _captchaToken != null;

  void _resetCaptcha() {
    if (!CaptchaConstants.isEnabled) return;
    setState(() {
      _captchaToken = null;
      _captchaKey++;
    });
  }

  @override
  void dispose() {
    _emailController.dispose();
    super.dispose();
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

  Future<void> _handleSend() async {
    if (_sending) return;
    if (!_formKey.currentState!.validate()) return;
    if (!_captchaReady) return;

    final email = _emailController.text.trim();
    setState(() => _sending = true);
    try {
      await ref
          .read(passwordResetRepositoryProvider)
          .requestReset(email: email, captchaToken: _captchaToken);
      if (!mounted) return;
      setState(() => _sentTo = email);
    } catch (error) {
      if (!mounted) return;
      _showSnack(
        title: 'Could not send',
        message: authErrorMessage(error),
        type: ContentType.failure,
      );
    } finally {
      if (mounted) {
        setState(() => _sending = false);
        _resetCaptcha();
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final sentTo = _sentTo;

    return Scaffold(
      appBar: AppBar(forceMaterialTransparency: true),
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.symmetric(horizontal: 24),
            child: sentTo == null
                ? _buildForm(theme)
                : _buildSent(theme, sentTo),
          ),
        ),
      ),
    );
  }

  Widget _buildForm(ThemeData theme) {
    return Form(
      key: _formKey,
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Icon(
            Icons.lock_reset_outlined,
            size: 64,
            color: theme.colorScheme.primary,
          ),
          const SizedBox(height: 32),
          Text(
            'Forgot password?',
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
            'Enter your email and we will send you a link to reset it.',
            style: theme.textTheme.bodyLarge?.copyWith(
              color: theme.colorScheme.onSurface.withValues(alpha: 0.6),
              height: 1.47,
            ),
            textAlign: TextAlign.center,
          ),
          const SizedBox(height: 48),
          AppTextField(
            controller: _emailController,
            keyboardType: TextInputType.emailAddress,
            textInputAction: TextInputAction.done,
            autofillHints: const [AutofillHints.email],
            labelText: 'Email',
            prefixIcon: const Icon(Icons.email_outlined),
            validator: (value) {
              if (value == null || value.trim().isEmpty) {
                return 'Email is required';
              }
              if (!value.contains('@')) {
                return 'Enter a valid email';
              }
              return null;
            },
            onFieldSubmitted: (_) => _handleSend(),
          ),
          if (CaptchaConstants.isEnabled) ...[
            const SizedBox(height: 16),
            TurnstileCaptcha(
              key: ValueKey(_captchaKey),
              onToken: (token) => setState(() => _captchaToken = token),
            ),
          ],
          const SizedBox(height: 32),
          AppButton(
            onPressed: _sending || !_captchaReady ? null : _handleSend,
            isLoading: _sending,
            child: const Text('Send reset link'),
          ),
        ],
      ),
    );
  }

  Widget _buildSent(ThemeData theme, String email) {
    return Column(
      mainAxisAlignment: MainAxisAlignment.center,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Icon(
          Icons.mark_email_read_outlined,
          size: 64,
          color: theme.colorScheme.primary,
        ),
        const SizedBox(height: 32),
        Text(
          'Check your email',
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
          'If $email has an account, we sent a link to reset the password. '
          'Open it, choose a new password, then come back and sign in.',
          style: theme.textTheme.bodyLarge?.copyWith(
            color: theme.colorScheme.onSurface.withValues(alpha: 0.6),
            height: 1.47,
          ),
          textAlign: TextAlign.center,
        ),
        const SizedBox(height: 48),
        AppButton(
          onPressed: () => context.go(AppRoutes.login),
          child: const Text('Back to Sign In'),
        ),
      ],
    );
  }
}
