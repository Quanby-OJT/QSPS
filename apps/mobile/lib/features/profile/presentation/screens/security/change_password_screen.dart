import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/network/network_status.dart';
import 'package:mobile/core/widgets/offline_banner.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/auth/presentation/utils/auth_validation.dart';
import 'package:mobile/features/profile/data/account_failure.dart';
import 'package:mobile/features/profile/data/account_repository.dart';
import 'package:mobile/shared/widgets/app_button.dart';
import 'package:mobile/shared/widgets/app_text_field.dart';
import 'package:mobile/shared/widgets/app_toast.dart';
import 'package:mobile/shared/widgets/app_form.dart';
import 'package:mobile/shared/widgets/app_text.dart';

/// Checks for the change-password form. Same rules as the server: at least
/// 8 characters (at most 128), different from the current password, typed
/// twice the same.
class ChangePasswordValidation {
  ChangePasswordValidation._();

  static const maxLength = 128;

  static String? current(String? value) =>
      (value ?? '').isEmpty ? 'Enter your current password' : null;

  static String? newPassword(String? value, {required String current}) {
    final text = value ?? '';
    if (text.isEmpty) return 'Enter a new password';
    final rule = AuthValidation.password(text);
    if (rule != null) return rule;
    if (text.length > maxLength) {
      return 'Password must be at most $maxLength characters';
    }
    if (text == current) {
      return 'Choose a password different from your current one';
    }
    return null;
  }

  static String? confirm(String? value, {required String newPassword}) {
    if ((value ?? '').isEmpty) return 'Type your new password again';
    if (value != newPassword) return 'Passwords do not match';
    return null;
  }
}

/// Change the password while signed in. Other devices are signed out; this
/// one stays signed in.
class ChangePasswordScreen extends ConsumerStatefulWidget {
  const ChangePasswordScreen({super.key});

  @override
  ConsumerState<ChangePasswordScreen> createState() =>
      _ChangePasswordScreenState();
}

class _ChangePasswordScreenState extends ConsumerState<ChangePasswordScreen> {
  final _formKey = GlobalKey<FormState>();
  final _current = TextEditingController();
  final _new = TextEditingController();
  final _confirm = TextEditingController();
  bool _obscured = true;
  bool _saving = false;

  @override
  void dispose() {
    _current.dispose();
    _new.dispose();
    _confirm.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    // Read-only offline mode (R023): saving needs the server.
    if (!ensureOnline(context)) return;
    if (_saving) return;
    FocusScope.of(context).unfocus();
    if (!AppForm.validateAndReveal(_formKey)) return;

    setState(() => _saving = true);
    try {
      await ref
          .read(accountRepositoryProvider)
          .changePassword(
            currentPassword: _current.text,
            newPassword: _new.text,
          );
      if (!mounted) return;
      AppToast.success(
        context,
        'Password changed. Other devices were signed out.',
      );
      context.pop(true);
    } catch (error) {
      if (!mounted) return;
      final failure = accountFailureFrom(error);
      if (failure.message == AccountErrorText.wrongCurrentPassword) {
        _current.clear();
      }
      AppToast.error(context, failure.message, title: 'Password not changed');
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  Widget _visibilityToggle() => IconButton(
    tooltip: _obscured ? 'Show passwords' : 'Hide passwords',
    icon: Icon(
      _obscured ? Icons.visibility_outlined : Icons.visibility_off_outlined,
    ),
    onPressed: () => setState(() => _obscured = !_obscured),
  );

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);

    return Scaffold(
      appBar: AppBar(title: const AppText(AppString.changePassword)),
      body: SafeArea(
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(
              maxWidth: AppSizes.maxContentWidth,
            ),
            child: SingleChildScrollView(
              padding: const EdgeInsets.all(AppSpacing.screen),
              child: AutofillGroup(
                child: AppForm(
                  formKey: _formKey,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Text(
                        context.l10n.useAtLeastCharactersWhenYou(
                          AuthValidation.passwordMinLength,
                        ),
                        style: theme.textTheme.bodyMedium?.copyWith(
                          color: theme.colorScheme.onSurfaceVariant,
                        ),
                      ),
                      const SizedBox(height: AppSpacing.s24),
                      AppTextField(
                        controller: _current,
                        labelText: 'Current password',
                        obscureText: _obscured,
                        keyboardType: TextInputType.visiblePassword,
                        textInputAction: TextInputAction.next,
                        autofillHints: const [AutofillHints.password],
                        prefixIcon: const Icon(Icons.lock_outline),
                        suffixIcon: _visibilityToggle(),
                        validator: ChangePasswordValidation.current,
                      ),
                      const SizedBox(height: AppSpacing.s12),
                      AppTextField(
                        controller: _new,
                        labelText: 'New password',
                        obscureText: _obscured,
                        keyboardType: TextInputType.visiblePassword,
                        textInputAction: TextInputAction.next,
                        autofillHints: const [AutofillHints.newPassword],
                        prefixIcon: const Icon(Icons.lock_reset_outlined),
                        validator: (value) =>
                            ChangePasswordValidation.newPassword(
                              value,
                              current: _current.text,
                            ),
                      ),
                      const SizedBox(height: AppSpacing.s12),
                      AppTextField(
                        controller: _confirm,
                        labelText: 'Confirm new password',
                        obscureText: _obscured,
                        keyboardType: TextInputType.visiblePassword,
                        textInputAction: TextInputAction.done,
                        autofillHints: const [AutofillHints.newPassword],
                        prefixIcon: const Icon(Icons.lock_reset_outlined),
                        validator: (value) => ChangePasswordValidation.confirm(
                          value,
                          newPassword: _new.text,
                        ),
                        onFieldSubmitted: (_) => _save(),
                      ),
                      const SizedBox(height: AppSpacing.s32),
                      AppButton(
                        onPressed: _saving || ref.watch(isOfflineProvider)
                            ? null
                            : _save,
                        isLoading: _saving,
                        child: const AppText(AppString.changePassword),
                      ),
                      const OfflineActionNote(),
                    ],
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
