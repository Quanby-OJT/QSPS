import 'package:awesome_snackbar_content/awesome_snackbar_content.dart';
import 'package:flutter/material.dart';
import 'package:mobile/features/auth/presentation/utils/auth_error_message.dart';
import 'package:mobile/features/auth/presentation/utils/auth_validation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/auth/presentation/widgets/turnstile_captcha.dart';
import 'package:mobile/core/constants/captcha_constants.dart';
import 'package:mobile/core/constants/privacy_notice_constants.dart';
import 'package:mobile/core/navigation/app_router.dart';
import 'package:mobile/shared/widgets/app_text_field.dart';
import 'package:mobile/shared/widgets/app_button.dart';

class RegisterScreen extends ConsumerStatefulWidget {
  const RegisterScreen({super.key});

  @override
  ConsumerState<RegisterScreen> createState() => _RegisterScreenState();
}

class _RegisterScreenState extends ConsumerState<RegisterScreen> {
  final _formKey = GlobalKey<FormState>();
  final _nameController = TextEditingController();
  final _emailController = TextEditingController();
  final _passwordController = TextEditingController();
  final _confirmPasswordController = TextEditingController();
  bool _obscurePassword = true;
  bool _obscureConfirmPassword = true;

  /// The Privacy Notice box. The backend refuses a sign-up without the
  /// notice version, so the form does not submit until it is ticked.
  bool _acceptedPrivacy = false;
  bool _showPrivacyError = false;

  /// AUTH-3: the current CAPTCHA token, and a key that is bumped to load a
  /// fresh challenge after every attempt (a token works once).
  String? _captchaToken;
  int _captchaKey = 0;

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
    _nameController.dispose();
    _emailController.dispose();
    _passwordController.dispose();
    _confirmPasswordController.dispose();
    super.dispose();
  }

  Future<void> _handleSignUp() async {
    final formValid = _formKey.currentState!.validate();
    if (!_acceptedPrivacy) setState(() => _showPrivacyError = true);
    if (!formValid || !_acceptedPrivacy) return;
    if (!_captchaReady) return;

    await ref
        .read(authStateProvider.notifier)
        .signUp(
          email: _emailController.text.trim(),
          password: _passwordController.text,
          name: _nameController.text.trim(),
          captchaToken: _captchaToken,
          privacyNoticeVersion: PrivacyNoticeConstants.version,
        );

    if (!mounted) return;
    _resetCaptcha();

    final authState = ref.read(authStateProvider);
    if (authState.hasError) {
      if (!context.mounted) return;
      ScaffoldMessenger.of(context)
        ..hideCurrentSnackBar()
        ..showSnackBar(
          SnackBar(
            elevation: 0,
            behavior: SnackBarBehavior.floating,
            backgroundColor: Colors.transparent,
            content: AwesomeSnackbarContent(
              title: 'Sign Up Failed',
              message: authErrorMessage(authState.error),
              contentType: ContentType.failure,
            ),
          ),
        );
    } else if (authState.hasValue && authState.value == null) {
      // No session and no error: the account must verify its email first.
      // The address travels as route data, not in the route's address, so
      // it never lands in navigation logs or analytics.
      if (!context.mounted) return;
      context.push(AppRoutes.checkEmail, extra: _emailController.text.trim());
    } else if (authState.hasValue && authState.value != null) {
      // Sign up succeeded â€“ go_router redirect will handle navigation.
      if (!context.mounted) return;
      ScaffoldMessenger.of(context)
        ..hideCurrentSnackBar()
        ..showSnackBar(
          SnackBar(
            elevation: 0,
            behavior: SnackBarBehavior.floating,
            backgroundColor: Colors.transparent,
            content: AwesomeSnackbarContent(
              title: 'Account Created!',
              message: 'Welcome aboard â€” your account is ready.',
              contentType: ContentType.success,
            ),
          ),
        );
    }
  }

  void _showPrivacyNotice() {
    showDialog<void>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: const Text('Privacy Notice'),
        content: const SingleChildScrollView(
          child: Text(PrivacyNoticeConstants.text),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(),
            child: const Text('Close'),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final authState = ref.watch(authStateProvider);
    final isLoading = authState.isLoading;
    final theme = Theme.of(context);

    return Scaffold(
      appBar: AppBar(title: const Text('Create Account')),
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.symmetric(horizontal: 24),
            child: Form(
              key: _formKey,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text(
                    'Join QSPS',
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
                    'Create an account to get started',
                    style: theme.textTheme.bodyLarge?.copyWith(
                      color: theme.colorScheme.onSurface.withValues(alpha: 0.6),
                      height: 1.47,
                    ),
                    textAlign: TextAlign.center,
                  ),
                  const SizedBox(height: 48),
                  AppTextField(
                    controller: _nameController,
                    textInputAction: TextInputAction.next,
                    autofillHints: const [AutofillHints.name],
                    labelText: 'Name',
                    prefixIcon: const Icon(Icons.person_outlined),
                    validator: (value) {
                      if (value == null || value.trim().isEmpty) {
                        return 'Name is required';
                      }
                      return null;
                    },
                  ),
                  const SizedBox(height: 12),
                  AppTextField(
                    controller: _emailController,
                    keyboardType: TextInputType.emailAddress,
                    textInputAction: TextInputAction.next,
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
                  ),
                  const SizedBox(height: 12),
                  AppTextField(
                    controller: _passwordController,
                    obscureText: _obscurePassword,
                    textInputAction: TextInputAction.next,
                    autofillHints: const [AutofillHints.newPassword],
                    labelText: 'Password',
                    prefixIcon: const Icon(Icons.lock_outlined),
                    suffixIcon: IconButton(
                      icon: Icon(
                        _obscurePassword
                            ? Icons.visibility_off
                            : Icons.visibility,
                      ),
                      onPressed: () {
                        setState(() {
                          _obscurePassword = !_obscurePassword;
                        });
                      },
                    ),
                    validator: (value) {
                      if (value == null || value.isEmpty) {
                        return 'Password is required';
                      }
                      if (value.length < AuthValidation.passwordMinLength) {
                        return AuthValidation.password(value);
                      }
                      return null;
                    },
                  ),
                  const SizedBox(height: 12),
                  AppTextField(
                    controller: _confirmPasswordController,
                    obscureText: _obscureConfirmPassword,
                    textInputAction: TextInputAction.done,
                    labelText: 'Confirm Password',
                    prefixIcon: const Icon(Icons.lock_outlined),
                    suffixIcon: IconButton(
                      icon: Icon(
                        _obscureConfirmPassword
                            ? Icons.visibility_off
                            : Icons.visibility,
                      ),
                      onPressed: () {
                        setState(() {
                          _obscureConfirmPassword = !_obscureConfirmPassword;
                        });
                      },
                    ),
                    validator: (value) {
                      if (value == null || value.isEmpty) {
                        return 'Please confirm your password';
                      }
                      if (value != _passwordController.text) {
                        return 'Passwords do not match';
                      }
                      return null;
                    },
                    onFieldSubmitted: (_) => _handleSignUp(),
                  ),
                  const SizedBox(height: 16),
                  CheckboxListTile(
                    value: _acceptedPrivacy,
                    onChanged: isLoading
                        ? null
                        : (value) => setState(() {
                            _acceptedPrivacy = value ?? false;
                            if (_acceptedPrivacy) _showPrivacyError = false;
                          }),
                    controlAffinity: ListTileControlAffinity.leading,
                    contentPadding: EdgeInsets.zero,
                    title: Text(
                      'I have read and accept the Privacy Notice',
                      style: theme.textTheme.bodyMedium,
                    ),
                  ),
                  Align(
                    alignment: Alignment.centerLeft,
                    child: AppTextButton(
                      onPressed: _showPrivacyNotice,
                      child: const Text('Read the Privacy Notice'),
                    ),
                  ),
                  if (_showPrivacyError)
                    Padding(
                      padding: const EdgeInsets.only(top: 4),
                      child: Text(
                        'Please accept the Privacy Notice to create an account.',
                        style: theme.textTheme.labelMedium?.copyWith(
                          color: theme.colorScheme.error,
                        ),
                      ),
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
                    onPressed: isLoading || !_captchaReady
                        ? null
                        : _handleSignUp,
                    isLoading: isLoading,
                    child: const Text('Sign Up'),
                  ),
                  const SizedBox(height: 24),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      Text(
                        'Already have an account?',
                        style: theme.textTheme.bodyLarge?.copyWith(
                          color: theme.colorScheme.onSurface.withValues(
                            alpha: 0.6,
                          ),
                        ),
                      ),
                      AppTextButton(
                        onPressed: () => context.pop(),
                        child: const Text('Sign In'),
                      ),
                    ],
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
