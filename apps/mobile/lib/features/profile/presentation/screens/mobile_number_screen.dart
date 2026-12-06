import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/widgets/offline_banner.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/profile/data/account_failure.dart';
import 'package:mobile/features/profile/data/account_repository.dart';
import 'package:mobile/features/profile/data/sms_settings.dart';
import 'package:mobile/features/profile/presentation/providers/sms_settings_provider.dart';
import 'package:mobile/features/profile/presentation/utils/mobile_number.dart';
import 'package:mobile/features/profile/presentation/widgets/account_tile.dart';
import 'package:mobile/shared/widgets/app_button.dart';
import 'package:mobile/shared/widgets/app_card.dart';
import 'package:mobile/shared/widgets/app_states.dart';
import 'package:mobile/shared/widgets/app_text_field.dart';
import 'package:mobile/shared/widgets/app_toast.dart';
import 'package:mobile/shared/widgets/section_header.dart';
import 'package:mobile/shared/widgets/settings_group.dart';
import 'package:mobile/shared/widgets/status_chip.dart';
import 'package:mobile/shared/widgets/app_form.dart';
import 'package:mobile/core/widgets/demo_mode_banner.dart';
import 'package:mobile/shared/widgets/app_text.dart';

/// Wrong codes the server accepts for one texted code before it needs a new
/// one.
const smsVerifyAttempts = 5;

/// How long "Send a new code" waits after a send.
const smsResendWait = Duration(seconds: 30);

/// Verify a mobile number with a texted code, and turn SMS notifications on
/// or off.
class MobileNumberScreen extends ConsumerWidget {
  const MobileNumberScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final state = ref.watch(smsSettingsProvider);

    return Scaffold(
      appBar: AppBar(title: const AppText(AppString.mobileNumberAndSms)),
      body: SafeArea(
        child: switch (state) {
          AsyncData(:final value) => _MobileNumberForm(settings: value),
          AsyncError(:final error) => ErrorState(
            title: 'Could not load your SMS settings',
            message: accountFailureFrom(error).message,
            onRetry: () => ref.invalidate(smsSettingsProvider),
          ),
          _ => const AppSkeletonList(
            semanticLabel: 'Loading your SMS settings',
            itemCount: 2,
          ),
        },
      ),
    );
  }
}

class _MobileNumberForm extends ConsumerStatefulWidget {
  const _MobileNumberForm({required this.settings});

  final SmsSettings settings;

  @override
  ConsumerState<_MobileNumberForm> createState() => _MobileNumberFormState();
}

class _MobileNumberFormState extends ConsumerState<_MobileNumberForm> {
  final _numberFormKey = GlobalKey<FormState>();
  final _codeFormKey = GlobalKey<FormState>();
  final _number = TextEditingController();
  final _code = TextEditingController();

  /// The number the last code went to, or null before any send.
  String? _sentTo;
  String? _codeError;
  int _wrongCodes = 0;
  bool _sending = false;
  bool _verifying = false;
  bool _savingPreference = false;
  int _resendIn = 0;
  Timer? _resendTimer;

  SmsSettings get _settings => widget.settings;

  /// Sign-in codes go to the number, so it cannot change now.
  bool get _numberLocked =>
      _settings.signInCodeChannel == SignInCodeChannel.sms;

  @override
  void initState() {
    super.initState();
    final saved = _settings.mobile;
    if (saved != null && saved.isNotEmpty) {
      _number.text = MobileNumber.display(
        MobileNumber.normalize(saved) ?? saved,
      );
    }
  }

  @override
  void dispose() {
    _resendTimer?.cancel();
    _number.dispose();
    _code.dispose();
    super.dispose();
  }

  void _startResendWait() {
    _resendTimer?.cancel();
    setState(() => _resendIn = smsResendWait.inSeconds);
    _resendTimer = Timer.periodic(const Duration(seconds: 1), (timer) {
      if (!mounted) return timer.cancel();
      setState(() => _resendIn = _resendIn > 0 ? _resendIn - 1 : 0);
      if (_resendIn == 0) timer.cancel();
    });
  }

  Future<void> _send() async {
    // Read-only offline mode (R023): saving needs the server.
    if (!ensureOnline(context)) return;
    if (_sending || _resendIn > 0) return;
    FocusScope.of(context).unfocus();
    if (!AppForm.validateAndReveal(_numberFormKey)) return;
    final mobile = MobileNumber.normalize(_number.text)!;

    final saved = MobileNumber.normalize(_settings.mobile);
    if (_settings.isMobileVerified && saved == mobile && _sentTo == null) {
      AppToast.info(context, 'This number is already verified.');
      return;
    }

    setState(() => _sending = true);
    try {
      await ref.read(accountRepositoryProvider).requestSmsCode(mobile);
      if (!mounted) return;
      setState(() {
        _sentTo = mobile;
        _wrongCodes = 0;
        _codeError = null;
        _code.clear();
      });
      _startResendWait();
      AppToast.success(
        context,
        'We texted a 6-digit code to ${MobileNumber.display(mobile)}. It is '
        'valid for 5 minutes.',
        title: 'Code sent',
      );
    } catch (error) {
      if (!mounted) return;
      AppToast.error(
        context,
        accountFailureFrom(error).message,
        title: 'Code not sent',
      );
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  Future<void> _verify() async {
    // Read-only offline mode (R023): saving needs the server.
    if (!ensureOnline(context)) return;
    if (_verifying) return;
    setState(() => _codeError = null);
    if (!AppForm.validateAndReveal(_codeFormKey)) return;

    setState(() => _verifying = true);
    try {
      final settings = await ref
          .read(accountRepositoryProvider)
          .verifySmsCode(_code.text.replaceAll(RegExp(r'\s'), ''));
      if (!mounted) return;
      _resendTimer?.cancel();
      setState(() {
        _sentTo = null;
        _resendIn = 0;
        _wrongCodes = 0;
        _code.clear();
      });
      ref.read(smsSettingsProvider.notifier).replace(settings);
      AppToast.success(context, 'Your mobile number is verified.');
    } catch (error) {
      if (!mounted) return;
      final failure = accountFailureFrom(error);
      final wrongCode = failure.message == AccountErrorText.smsWrongCode;
      setState(() {
        _code.clear();
        if (wrongCode) _wrongCodes++;
        if (wrongCode && _wrongCodes >= smsVerifyAttempts) {
          // The server ignores this code now; only a new one can work.
          _codeError = AccountErrorText.smsTooManyWrongCodes;
          _sentTo = null;
          _resendTimer?.cancel();
          _resendIn = 0;
        } else {
          _codeError = failure.message;
        }
      });
    } finally {
      if (mounted) setState(() => _verifying = false);
    }
  }

  Future<void> _setNotifications(bool on) async {
    if (_savingPreference) return;
    setState(() => _savingPreference = true);
    try {
      final settings = await ref
          .read(accountRepositoryProvider)
          .updateSmsPreferences(
            smsNotificationsEnabled: on,
            signInCodeChannel: _settings.signInCodeChannel,
          );
      ref.read(smsSettingsProvider.notifier).replace(settings);
      if (!mounted) return;
      AppToast.success(
        context,
        on ? 'SMS notifications are on.' : 'SMS notifications are off.',
      );
    } catch (error) {
      if (!mounted) return;
      AppToast.error(
        context,
        accountFailureFrom(error).message,
        title: 'Not saved',
      );
    } finally {
      if (mounted) setState(() => _savingPreference = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final verified = _settings.isMobileVerified;
    final savedNumber = _settings.mobile;

    return Center(
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: AppSizes.maxContentWidth),
        child: ListView(
          padding: const EdgeInsets.symmetric(vertical: AppSpacing.s16),
          children: [
            const SectionHeader(title: 'Mobile number'),
            AppCard(
              margin: const EdgeInsets.symmetric(
                horizontal: AppSpacing.s16,
                vertical: AppSpacing.s8,
              ),
              padding: const EdgeInsets.all(AppSpacing.s16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  // Wraps the status under the number when the text is very
                  // large.
                  Wrap(
                    spacing: AppSpacing.s8,
                    runSpacing: AppSpacing.s8,
                    crossAxisAlignment: WrapCrossAlignment.center,
                    alignment: WrapAlignment.spaceBetween,
                    children: [
                      Text(
                        savedNumber == null || savedNumber.isEmpty
                            ? 'No number yet'
                            : MobileNumber.display(
                                MobileNumber.normalize(savedNumber) ??
                                    savedNumber,
                              ),
                        style: theme.textTheme.titleMedium?.copyWith(
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                      StatusChip(
                        label: verified ? 'Verified' : 'Not verified',
                        tone: verified ? StatusTone.good : StatusTone.waiting,
                        icon: verified ? Icons.check : null,
                      ),
                    ],
                  ),
                  const SizedBox(height: AppSpacing.s8),
                  Text(
                    _numberLocked
                        ? 'Sign-in codes go to this number. To change it, '
                              'first switch sign-in codes to email in '
                              'Two-step verification.'
                        : verified
                        ? 'To use a different number, enter it and verify '
                              'it with a code.'
                        : 'Verify your number to get booking updates and '
                              'sign-in codes by SMS.',
                    style: theme.textTheme.bodyMedium?.copyWith(
                      color: theme.colorScheme.onSurfaceVariant,
                    ),
                  ),
                  if (!_numberLocked) ..._verifyFields(context),
                ],
              ),
            ),
            const SizedBox(height: AppSpacing.s8),
            const SectionHeader(title: 'Text messages'),
            SettingsGroup(
              children: [
                AccountTile(
                  enabled: verified && !_savingPreference,
                  leading: Icon(
                    Icons.sms_outlined,
                    color: theme.colorScheme.primary,
                  ),
                  title: const AppText(AppString.smsNotifications),
                  subtitle: Text(
                    verified
                        ? 'Booking and payment updates by text message.'
                        : 'Verify your mobile number to turn these on.',
                  ),
                  trailing: Switch(
                    value: _settings.smsNotificationsEnabled,
                    onChanged: verified && !_savingPreference
                        ? _setNotifications
                        : null,
                  ),
                  onTap: verified && !_savingPreference
                      ? () => _setNotifications(
                          !_settings.smsNotificationsEnabled,
                        )
                      : null,
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  List<Widget> _verifyFields(BuildContext context) {
    final theme = Theme.of(context);
    final sent = _sentTo != null;

    return [
      const SizedBox(height: AppSpacing.s16),
      AppForm(
        formKey: _numberFormKey,
        child: AppTextField(
          controller: _number,
          labelText: 'Mobile number',
          hintText: '0917 123 4567',
          keyboardType: TextInputType.phone,
          textInputAction: TextInputAction.send,
          autofillHints: const [AutofillHints.telephoneNumber],
          inputFormatters: [
            FilteringTextInputFormatter.allow(RegExp(r'[0-9+\-() ]')),
            LengthLimitingTextInputFormatter(20),
          ],
          prefixIcon: const Icon(Icons.phone_outlined),
          validator: MobileNumber.validate,
          onFieldSubmitted: (_) => _send(),
        ),
      ),
      const SizedBox(height: AppSpacing.s16),
      AppButton(
        onPressed: _sending || _resendIn > 0 ? null : _send,
        isLoading: _sending,
        isSecondary: sent,
        icon: Icons.sms_outlined,
        child: Text(
          !sent
              ? 'Text me a code'
              : _resendIn > 0
              ? 'Send a new code in ${_resendIn}s'
              : 'Send a new code',
        ),
      ),
      if (sent) ...[
        const SizedBox(height: AppSpacing.s24),
        Text(
          context.l10n.enterTheCodeWeTextedTo(MobileNumber.display(_sentTo!)),
          style: theme.textTheme.bodyMedium,
        ),
        const DemoSmsHint(),
        const SizedBox(height: AppSpacing.s8),
        AppForm(
          formKey: _codeFormKey,
          child: AppTextField(
            controller: _code,
            labelText: 'Verification code',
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
            onFieldSubmitted: (_) => _verify(),
          ),
        ),
      ],
      if (_codeError != null)
        Padding(
          padding: const EdgeInsets.only(top: AppSpacing.s8),
          child: Semantics(
            liveRegion: true,
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Icon(
                  Icons.error_outline,
                  size: AppSizes.iconSmall,
                  color: theme.colorScheme.error,
                ),
                const SizedBox(width: AppSpacing.s8),
                Expanded(
                  child: Text(
                    _codeError!,
                    style: theme.textTheme.bodyMedium?.copyWith(
                      color: theme.colorScheme.error,
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      if (sent) ...[
        const SizedBox(height: AppSpacing.s16),
        AppButton(
          onPressed: _verifying ? null : _verify,
          isLoading: _verifying,
          child: const AppText(AppString.verifyNumber),
        ),
      ],
    ];
  }
}
