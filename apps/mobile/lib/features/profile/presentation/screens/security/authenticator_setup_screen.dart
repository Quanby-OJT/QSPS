import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/widgets/offline_banner.dart';
import 'package:mobile/core/theme/app_colors.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/auth/data/two_factor_repository.dart';
import 'package:mobile/features/profile/data/account_failure.dart';
import 'package:mobile/features/profile/presentation/utils/mobile_number.dart';
import 'package:mobile/features/profile/presentation/widgets/password_prompt.dart';
import 'package:mobile/features/profile/presentation/widgets/recovery_codes_view.dart';
import 'package:mobile/shared/widgets/app_button.dart';
import 'package:mobile/shared/widgets/app_card.dart';
import 'package:mobile/shared/widgets/app_dialog.dart';
import 'package:mobile/shared/widgets/app_text_field.dart';
import 'package:mobile/shared/widgets/app_toast.dart';
import 'package:qr_flutter/qr_flutter.dart';
import 'package:url_launcher/url_launcher.dart';
import 'package:mobile/shared/widgets/app_form.dart';
import 'package:mobile/shared/layout/app_layout.dart';
import 'package:mobile/shared/widgets/app_text.dart';

/// Opens an `otpauth://` link in an authenticator app. Returns whether one
/// opened it. Replaceable in tests.
typedef AuthenticatorLauncher = Future<bool> Function(Uri uri);

Future<bool> _launchAuthenticator(Uri uri) async {
  try {
    return await launchUrl(uri, mode: LaunchMode.externalApplication);
  } catch (_) {
    return false;
  }
}

enum _SetupStep { intro, link, codes }

/// Turns on two-step verification with an authenticator app.
///
/// 1. The password is asked again, and the server returns a key.
/// 2. The user adds the key to an authenticator app (open the app, copy the
///    key, or scan the QR code from another phone) and types the first code.
///    Only this turns two-step verification on.
/// 3. The recovery codes are shown once, and the user confirms they saved
///    them.
///
/// Pops with `true` once two-step verification is on.
class AuthenticatorSetupScreen extends ConsumerStatefulWidget {
  const AuthenticatorSetupScreen({super.key, this.launcher});

  final AuthenticatorLauncher? launcher;

  @override
  ConsumerState<AuthenticatorSetupScreen> createState() =>
      _AuthenticatorSetupScreenState();
}

class _AuthenticatorSetupScreenState
    extends ConsumerState<AuthenticatorSetupScreen> {
  final _codeFormKey = GlobalKey<FormState>();
  final _codeController = TextEditingController();

  _SetupStep _step = _SetupStep.intro;
  AuthenticatorEnrolment? _enrolment;
  bool _busy = false;
  bool _codesSaved = false;

  @override
  void dispose() {
    _codeController.dispose();
    super.dispose();
  }

  Future<void> _start() async {
    // Read-only offline mode (R023): saving needs the server.
    if (!ensureOnline(context)) return;
    if (_busy) return;
    final password = await askForPassword(
      context,
      title: 'Confirm your password',
      message: 'Enter your password to set up two-step verification.',
      confirmLabel: 'Continue',
    );
    if (password == null || !mounted) return;

    setState(() => _busy = true);
    try {
      final enrolment = await ref
          .read(twoFactorRepositoryProvider)
          .startAuthenticator(password);
      if (!mounted) return;
      setState(() {
        _enrolment = enrolment;
        _step = _SetupStep.link;
      });
    } catch (error) {
      if (!mounted) return;
      AppToast.error(
        context,
        twoFactorSettingsFailure(error).message,
        title: 'Could not start',
      );
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _openAuthenticator() async {
    final uri = Uri.tryParse(_enrolment?.totpUri ?? '');
    final opened =
        uri != null && await (widget.launcher ?? _launchAuthenticator)(uri);
    if (opened || !mounted) return;
    AppToast.warning(
      context,
      'No authenticator app opened it. Copy the setup key into your app '
      'instead.',
      title: 'Could not open',
    );
  }

  Future<void> _copyKey() async {
    await Clipboard.setData(ClipboardData(text: _enrolment?.setupKey ?? ''));
    if (!mounted) return;
    AppToast.success(context, 'Setup key copied.');
  }

  Future<void> _confirm() async {
    // Read-only offline mode (R023): saving needs the server.
    if (!ensureOnline(context)) return;
    if (_busy || !AppForm.validateAndReveal(_codeFormKey)) return;

    setState(() => _busy = true);
    try {
      await ref
          .read(twoFactorRepositoryProvider)
          .confirmAuthenticator(
            _codeController.text.replaceAll(RegExp(r'\s'), ''),
          );
      if (!mounted) return;
      setState(() => _step = _SetupStep.codes);
      AppToast.success(context, 'Two-step verification is on.');
    } catch (error) {
      if (!mounted) return;
      _codeController.clear();
      AppToast.error(
        context,
        twoFactorSettingsFailure(error).message,
        title: 'Code not accepted',
      );
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  void _finish() => context.pop(true);

  /// Leaving before the codes were saved: they are never shown again.
  Future<void> _confirmLeave() async {
    final leave = await AppDialog.confirm(
      context,
      title: 'Leave without saving?',
      message:
          'Your recovery codes will not be shown again. Without them you '
          'cannot sign in if you lose your phone.',
      confirmLabel: 'Leave',
      cancelLabel: 'Stay',
      destructive: true,
      icon: Icons.warning_amber_outlined,
    );
    if (leave && mounted) _finish();
  }

  @override
  Widget build(BuildContext context) {
    return PopScope(
      canPop: _step != _SetupStep.codes,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop && !_codesSaved) _confirmLeave();
        if (!didPop && _codesSaved) _finish();
      },
      child: Scaffold(
        appBar: AppBar(title: const AppText(AppString.authenticatorApp)),
        body: SafeArea(
          child: Center(
            child: ConstrainedBox(
              constraints: const BoxConstraints(
                maxWidth: AppSizes.maxContentWidth,
              ),
              child: ListView(
                padding: const EdgeInsets.all(AppSpacing.screen),
                children: switch (_step) {
                  _SetupStep.intro => _intro(context),
                  _SetupStep.link => _link(context),
                  _SetupStep.codes => _codes(context),
                },
              ),
            ),
          ),
        ),
      ),
    );
  }

  Widget _title(BuildContext context, String text) => Text(
    text,
    style: Theme.of(
      context,
    ).textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w700),
  );

  Widget _body(BuildContext context, String text) => Text(
    text,
    style: Theme.of(context).textTheme.bodyMedium?.copyWith(
      color: Theme.of(context).colorScheme.onSurfaceVariant,
    ),
  );

  List<Widget> _intro(BuildContext context) => [
    Icon(
      Icons.phonelink_lock_outlined,
      size: AppSizes.iconHero,
      color: Theme.of(context).colorScheme.primary,
    ),
    const SizedBox(height: AppSpacing.s16),
    _title(context, 'Protect your account with a second step'),
    const SizedBox(height: AppSpacing.s8),
    _body(
      context,
      'After your password, you will also enter a 6-digit code from an '
      'authenticator app such as Google Authenticator or Microsoft '
      'Authenticator.',
    ),
    const SizedBox(height: AppSpacing.s16),
    _body(
      context,
      'You will get recovery codes too. Each works once, if you ever lose '
      'your phone.',
    ),
    const SizedBox(height: AppSpacing.s32),
    AppButton(
      onPressed: _busy ? null : _start,
      isLoading: _busy,
      child: const AppText(AppString.getStarted),
    ),
  ];

  List<Widget> _link(BuildContext context) {
    final theme = Theme.of(context);
    final enrolment = _enrolment!;
    final colors = AppColors.of(context);

    return [
      _title(context, 'Add QSPS to your authenticator app'),
      const SizedBox(height: AppSpacing.s8),
      _body(
        context,
        'Open your authenticator app from here, or copy the setup key into '
        'it. On another phone you can scan the QR code instead.',
      ),
      const SizedBox(height: AppSpacing.s16),
      AppButton(
        onPressed: _openAuthenticator,
        icon: Icons.open_in_new,
        child: const AppText(AppString.openAuthenticatorApp),
      ),
      const SizedBox(height: AppSpacing.s16),
      AppCard(
        margin: EdgeInsets.zero,
        padding: const EdgeInsets.all(AppSpacing.s16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            AppText(
              AppString.setupKey,
              style: theme.textTheme.labelLarge?.copyWith(
                color: theme.colorScheme.onSurfaceVariant,
              ),
            ),
            const SizedBox(height: AppSpacing.s4),
            MinTapHeight(
              child: SelectableText(
                enrolment.setupKey,
                key: const ValueKey('setup-key'),
                style: theme.textTheme.titleMedium?.copyWith(
                  fontFamily: 'monospace',
                  letterSpacing: 1,
                ),
              ),
            ),
            const SizedBox(height: AppSpacing.s12),
            AppButton(
              onPressed: _copyKey,
              isSecondary: true,
              icon: Icons.copy_outlined,
              child: const AppText(AppString.copySetupKey),
            ),
            const SizedBox(height: AppSpacing.s16),
            Center(
              child: Semantics(
                image: true,
                label: 'QR code for your authenticator app',
                child: Container(
                  padding: const EdgeInsets.all(AppSpacing.s12),
                  decoration: BoxDecoration(
                    color: colors.qrBackground,
                    borderRadius: AppRadii.mediumRadius,
                  ),
                  child: QrImageView(
                    data: enrolment.totpUri,
                    version: QrVersions.auto,
                    size: 180,
                    backgroundColor: colors.qrBackground,
                    eyeStyle: QrEyeStyle(
                      eyeShape: QrEyeShape.square,
                      color: colors.qrForeground,
                    ),
                    dataModuleStyle: QrDataModuleStyle(
                      dataModuleShape: QrDataModuleShape.square,
                      color: colors.qrForeground,
                    ),
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
      const SizedBox(height: AppSpacing.s24),
      AppForm(
        formKey: _codeFormKey,
        child: AppTextField(
          controller: _codeController,
          labelText: 'Code from the app',
          hintText: '123456',
          keyboardType: TextInputType.number,
          textInputAction: TextInputAction.done,
          autofillHints: const [AutofillHints.oneTimeCode],
          inputFormatters: [
            FilteringTextInputFormatter.digitsOnly,
            LengthLimitingTextInputFormatter(6),
          ],
          prefixIcon: const Icon(Icons.pin_outlined),
          validator: validateSixDigitCode,
          onFieldSubmitted: (_) => _confirm(),
        ),
      ),
      const SizedBox(height: AppSpacing.s24),
      AppButton(
        onPressed: _busy ? null : _confirm,
        isLoading: _busy,
        child: const AppText(AppString.verifyAndTurnOn),
      ),
    ];
  }

  List<Widget> _codes(BuildContext context) => [
    _title(context, 'Save your recovery codes'),
    const SizedBox(height: AppSpacing.s8),
    _body(
      context,
      'If you lose your phone, sign in with one of these codes. Each code '
      'works once. Store them somewhere safe, such as a password manager. '
      'They will not be shown again.',
    ),
    const SizedBox(height: AppSpacing.s16),
    RecoveryCodesView(codes: _enrolment!.recoveryCodes),
    const SizedBox(height: AppSpacing.s16),
    CheckboxListTile(
      value: _codesSaved,
      onChanged: (value) => setState(() => _codesSaved = value ?? false),
      contentPadding: EdgeInsets.zero,
      controlAffinity: ListTileControlAffinity.leading,
      title: const AppText(AppString.iSavedMyRecoveryCodes),
    ),
    const SizedBox(height: AppSpacing.s16),
    AppButton(
      onPressed: _codesSaved ? _finish : null,
      child: const AppText(AppString.done),
    ),
  ];
}
