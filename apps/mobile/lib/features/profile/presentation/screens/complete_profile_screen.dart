import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/network/network_status.dart';
import 'package:mobile/core/widgets/offline_banner.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/auth/presentation/utils/auth_error_message.dart';
import 'package:mobile/features/profile/presentation/providers/client_profile_provider.dart';
import 'package:mobile/features/profile/presentation/widgets/profile_form_fields.dart';
import 'package:mobile/shared/widgets/app_toast.dart';
import 'package:mobile/shared/widgets/app_button.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/shared/layout/app_layout.dart';
import 'package:mobile/shared/widgets/app_form.dart';
import 'package:mobile/shared/widgets/app_text.dart';

/// The "Complete your profile" form (MOB-1), the same five fields as the web.
///
/// The router sends a signed-in client here until the profile is complete, so
/// there is nothing to go back to. Saving moves the user on by itself: the new
/// profile is complete, and the router lets them in.
class CompleteProfileScreen extends ConsumerStatefulWidget {
  const CompleteProfileScreen({super.key});

  @override
  ConsumerState<CompleteProfileScreen> createState() =>
      _CompleteProfileScreenState();
}

class _CompleteProfileScreenState extends ConsumerState<CompleteProfileScreen>
    with SubmitGuard {
  final _formKey = GlobalKey<FormState>();
  final _fields = ProfileFormControllers();

  @override
  void initState() {
    super.initState();
    // Start from whatever the server already has, so a half-filled profile
    // does not make the user type everything again.
    _fields.fill(
      ref.read(clientProfileProvider).value,
      fallbackName: ref.read(currentUserProvider)?.name ?? '',
    );
  }

  @override
  void dispose() {
    _fields.dispose();
    super.dispose();
  }

  Future<void> _handleSave() => guardSubmit(() async {
    // Read-only offline mode (R023): saving needs the server.
    if (!ensureOnline(context)) return;
    FocusScope.of(context).unfocus();
    if (!AppForm.validateAndReveal(_formKey)) return;

    final values = _fields.values();
    try {
      await ref
          .read(clientProfileProvider.notifier)
          .save(
            name: values.name,
            mobile: values.mobile,
            birthDate: values.birthDate,
            nationality: values.nationality,
            gender: values.gender,
          );
    } catch (error) {
      if (!mounted) return;
      AppToast.show(
        context,
        title: 'Could not save',
        message: authErrorMessage(error),
        type: AppToastType.error,
      );
    }
  });

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);

    return Scaffold(
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: contentPadding(context, vertical: AppSpacing.s24),
            child: AppForm(
              formKey: _formKey,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Semantics(
                    header: true,
                    child: AppText(
                      AppString.completeYourProfile,
                      style: theme.textTheme.headlineMedium?.copyWith(
                        fontWeight: FontWeight.w600,
                        color: theme.colorScheme.onSurface,
                        letterSpacing: -0.5,
                        height: 1.1,
                      ),
                      textAlign: TextAlign.center,
                    ),
                  ),
                  const SizedBox(height: AppSpacing.s8),
                  AppText(
                    AppString.weNeedAFewDetailsBefore,
                    style: theme.textTheme.bodyLarge?.copyWith(
                      color: theme.colorScheme.onSurfaceVariant,
                      height: 1.47,
                    ),
                    textAlign: TextAlign.center,
                  ),
                  const SizedBox(height: AppSpacing.s32),
                  ProfileFormFields(
                    controllers: _fields,
                    onSubmitted: _handleSave,
                  ),
                  const SizedBox(height: AppSpacing.s32),
                  AppButton(
                    onPressed: isSubmitting || ref.watch(isOfflineProvider)
                        ? null
                        : _handleSave,
                    isLoading: isSubmitting,
                    child: const AppText(AppString.saveAndContinue),
                  ),
                  const OfflineActionNote(),
                  const SizedBox(height: AppSpacing.s16),
                  AppTextButton(
                    onPressed: isSubmitting
                        ? null
                        : () => ref.read(authStateProvider.notifier).signOut(),
                    child: const AppText(AppString.signOut),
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
