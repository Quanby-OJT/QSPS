import 'package:mobile/shared/widgets/app_toast.dart';
import 'package:flutter/material.dart';
import 'package:mobile/features/auth/presentation/utils/auth_error_message.dart';
import 'package:mobile/features/auth/presentation/utils/auth_validation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/navigation/app_router.dart';
import 'package:mobile/features/auth/data/auth_repository.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/auth/presentation/widgets/turnstile_captcha.dart';
import 'package:mobile/core/constants/captcha_constants.dart';
import 'package:mobile/shared/widgets/app_form.dart';
import 'package:mobile/shared/widgets/app_text_field.dart';
import 'package:mobile/shared/widgets/app_button.dart';
import 'package:mobile/shared/widgets/brand_logo.dart';
import 'package:mobile/features/auth/presentation/widgets/auth_layout.dart';
import 'package:mobile/shared/widgets/app_text.dart';

class LoginScreen extends ConsumerStatefulWidget {
  const LoginScreen({super.key});

  @override
  ConsumerState<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends ConsumerState<LoginScreen> with SubmitGuard {
  final _formKey = GlobalKey<FormState>();
  final _emailController = TextEditingController();
  final _passwordController = TextEditingController();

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
    _emailController.dispose();
    _passwordController.dispose();
    super.dispose();
  }

  /// One request at a time, however often Sign In or Done is pressed.
  Future<void> _handleSignIn() => guardSubmit(_signIn);

  Future<void> _signIn() async {
    if (ref.read(authStateProvider).isLoading) return;
    if (!AppForm.validateAndReveal(_formKey)) return;
    if (!_captchaReady) return;

    await ref
        .read(authStateProvider.notifier)
        .signIn(
          email: _emailController.text.trim(),
          password: _passwordController.text,
          captchaToken: _captchaToken,
        );

    if (!mounted) return;
    _resetCaptcha();

    final authState = ref.read(authStateProvider);
    if (authState.error is TwoFactorRequiredException) {
      // The password was accepted; the account needs its second step.
      context.push(AppRoutes.twoFactor);
      return;
    }
    if (authState.hasError) {
      if (!context.mounted) return;

      // Show a fixed, mapped string. Never `toString()`, and never
      // the server's own text: `error.message` embeds the host and port it
      // tried to reach, which then lands in a user's screenshot.
      final message = authErrorMessage(authState.error);

      AppToast.error(context, message, title: 'Sign in failed');
    } else if (authState.hasValue && authState.value != null) {
      // Offer to save the email and password in the password manager.
      AppForm.finishAutofill();
      AppToast.success(
        context,
        'You have signed in successfully.',
        title: 'Welcome back',
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final authState = ref.watch(authStateProvider);
    final isLoading = authState.isLoading || isSubmitting;
    final theme = Theme.of(context);

    return Scaffold(
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: AuthStyles.padding(context),
            keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
            child: AppForm(
              formKey: _formKey,
              child: Column(
                mainAxisAlignment: MainAxisAlignment.center,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  const BrandLogo(size: 88),
                  const SizedBox(height: 32),
                  AppText(
                    AppString.welcomeBack,
                    style: AuthStyles.title(theme),
                    textAlign: TextAlign.center,
                  ),
                  const SizedBox(height: 8),
                  AppText(
                    AppString.signInToContinue,
                    style: AuthStyles.subtitle(theme),
                    textAlign: TextAlign.center,
                  ),
                  const SizedBox(height: 48),
                  AppTextField(
                    controller: _emailController,
                    keyboardType: TextInputType.emailAddress,
                    textInputAction: TextInputAction.next,
                    autofillHints: const [AutofillHints.email],
                    labelText: 'Email',
                    prefixIcon: const Icon(Icons.email_outlined),
                    validator: AuthValidation.email,
                  ),
                  const SizedBox(height: 12),
                  AppTextField(
                    controller: _passwordController,
                    isPassword: true,
                    textInputAction: TextInputAction.done,
                    autofillHints: const [AutofillHints.password],
                    labelText: 'Password',
                    prefixIcon: const Icon(Icons.lock_outlined),
                    validator: AuthValidation.password,
                    onFieldSubmitted: (_) => _handleSignIn(),
                  ),
                  Align(
                    alignment: Alignment.centerRight,
                    child: AppTextButton(
                      onPressed: () => context.push(AppRoutes.forgotPassword),
                      child: const AppText(AppString.forgotPassword),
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
                        : _handleSignIn,
                    isLoading: isLoading,
                    child: const AppText(AppString.signIn),
                  ),
                  const SizedBox(height: 24),
                  Wrap(
                    alignment: WrapAlignment.center,
                    crossAxisAlignment: WrapCrossAlignment.center,
                    children: [
                      AppText(
                        AppString.donTHaveAnAccount,
                        style: theme.textTheme.bodyLarge?.copyWith(
                          color: theme.colorScheme.onSurfaceVariant,
                        ),
                      ),
                      AppTextButton(
                        onPressed: () => context.push(AppRoutes.register),
                        child: const AppText(AppString.signUp),
                      ),
                    ],
                  ),
                  Center(
                    child: AppTextButton(
                      onPressed: () => context.push(AppRoutes.help),
                      child: const AppText(AppString.needHelp),
                    ),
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
