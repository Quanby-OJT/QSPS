import 'package:mobile/shared/widgets/app_toast.dart';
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
import 'package:mobile/shared/widgets/app_form.dart';
import 'package:mobile/shared/widgets/app_text_field.dart';
import 'package:mobile/shared/widgets/app_button.dart';
import 'package:mobile/shared/widgets/app_dialog.dart';
import 'package:mobile/features/auth/presentation/widgets/auth_layout.dart';
import 'package:mobile/shared/widgets/app_text.dart';

class RegisterScreen extends ConsumerStatefulWidget {
  const RegisterScreen({super.key});

  @override
  ConsumerState<RegisterScreen> createState() => _RegisterScreenState();
}

class _RegisterScreenState extends ConsumerState<RegisterScreen>
    with SubmitGuard {
  final _formKey = GlobalKey<FormState>();
  final _nameController = TextEditingController();
  final _emailController = TextEditingController();
  final _passwordController = TextEditingController();
  final _confirmPasswordController = TextEditingController();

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

  /// One request at a time, however often Sign Up or Done is pressed.
  Future<void> _handleSignUp() => guardSubmit(_signUp);

  Future<void> _signUp() async {
    if (ref.read(authStateProvider).isLoading) return;
    final formValid = AppForm.validateAndReveal(_formKey);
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
      AppToast.error(
        context,
        authErrorMessage(authState.error),
        title: 'Sign up failed',
      );
    } else if (authState.hasValue && authState.value == null) {
      // No session and no error: the account must verify its email first.
      // The address travels as route data, not in the route's address, so
      // it never lands in navigation logs or analytics.
      if (!context.mounted) return;
      AppForm.finishAutofill();
      context.push(AppRoutes.checkEmail, extra: _emailController.text.trim());
    } else if (authState.hasValue && authState.value != null) {
      // Sign up succeeded: go_router redirect will handle navigation.
      if (!context.mounted) return;
      AppForm.finishAutofill();
      AppToast.success(
        context,
        'Welcome aboard. Your account is ready.',
        title: 'Account created',
      );
    }
  }

  void _showPrivacyNotice() {
    AppDialog.info(
      context,
      title: 'Privacy Notice',
      message: PrivacyNoticeConstants.text,
      icon: Icons.privacy_tip_outlined,
    );
  }

  @override
  Widget build(BuildContext context) {
    final authState = ref.watch(authStateProvider);
    final isLoading = authState.isLoading || isSubmitting;
    final theme = Theme.of(context);

    return Scaffold(
      appBar: AppBar(title: const AppText(AppString.createAccount)),
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: AuthStyles.padding(context),
            keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
            child: AppForm(
              formKey: _formKey,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  AppText(
                    AppString.joinQsps,
                    style: AuthStyles.title(theme),
                    textAlign: TextAlign.center,
                  ),
                  const SizedBox(height: 8),
                  AppText(
                    AppString.createAnAccountToGetStarted,
                    style: AuthStyles.subtitle(theme),
                    textAlign: TextAlign.center,
                  ),
                  const SizedBox(height: 48),
                  AppTextField(
                    controller: _nameController,
                    textInputAction: TextInputAction.next,
                    autofillHints: const [AutofillHints.name],
                    textCapitalization: TextCapitalization.words,
                    labelText: 'Name',
                    prefixIcon: const Icon(Icons.person_outlined),
                    validator: AuthValidation.name,
                  ),
                  const SizedBox(height: 12),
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
                    textInputAction: TextInputAction.next,
                    autofillHints: const [AutofillHints.newPassword],
                    labelText: 'Password',
                    helperText: AuthValidation.passwordRules,
                    prefixIcon: const Icon(Icons.lock_outlined),
                    validator: AuthValidation.password,
                  ),
                  const SizedBox(height: 12),
                  AppTextField(
                    controller: _confirmPasswordController,
                    isPassword: true,
                    textInputAction: TextInputAction.done,
                    autofillHints: const [AutofillHints.newPassword],
                    labelText: 'Confirm Password',
                    prefixIcon: const Icon(Icons.lock_outlined),
                    validator: (value) => AuthValidation.confirmPassword(
                      value,
                      _passwordController.text,
                    ),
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
                    title: AppText(
                      AppString.iHaveReadAndAcceptThe,
                      style: theme.textTheme.bodyMedium,
                    ),
                  ),
                  Align(
                    alignment: Alignment.centerLeft,
                    child: AppTextButton(
                      onPressed: _showPrivacyNotice,
                      child: const AppText(AppString.readThePrivacyNotice),
                    ),
                  ),
                  if (_showPrivacyError)
                    Padding(
                      padding: const EdgeInsets.only(top: 4),
                      child: AppText(
                        AppString.pleaseAcceptThePrivacyNoticeTo,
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
                    child: const AppText(AppString.signUp),
                  ),
                  const SizedBox(height: 24),
                  Wrap(
                    alignment: WrapAlignment.center,
                    crossAxisAlignment: WrapCrossAlignment.center,
                    children: [
                      AppText(
                        AppString.alreadyHaveAnAccount,
                        style: theme.textTheme.bodyLarge?.copyWith(
                          color: theme.colorScheme.onSurfaceVariant,
                        ),
                      ),
                      AppTextButton(
                        onPressed: () => context.pop(),
                        child: const AppText(AppString.signIn),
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
