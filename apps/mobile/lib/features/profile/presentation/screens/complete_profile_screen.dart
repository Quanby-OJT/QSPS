import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/auth/presentation/utils/auth_error_message.dart';
import 'package:mobile/features/profile/presentation/providers/client_profile_provider.dart';
import 'package:mobile/features/profile/presentation/widgets/profile_form_fields.dart';
import 'package:mobile/shared/widgets/app_toast.dart';
import 'package:mobile/shared/widgets/app_button.dart';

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

class _CompleteProfileScreenState extends ConsumerState<CompleteProfileScreen> {
  final _formKey = GlobalKey<FormState>();
  final _fields = ProfileFormControllers();

  bool _saving = false;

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

  Future<void> _handleSave() async {
    if (_saving) return;
    if (!_formKey.currentState!.validate()) return;

    setState(() => _saving = true);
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
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);

    return Scaffold(
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 24),
            child: Form(
              key: _formKey,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text(
                    'Complete your profile',
                    style: theme.textTheme.headlineMedium?.copyWith(
                      fontWeight: FontWeight.w600,
                      color: theme.colorScheme.onSurface.withValues(alpha: 0.9),
                      letterSpacing: -0.5,
                      height: 1.1,
                    ),
                    textAlign: TextAlign.center,
                  ),
                  const SizedBox(height: 8),
                  Text(
                    'We need a few details before you can book BOQ services.',
                    style: theme.textTheme.bodyLarge?.copyWith(
                      color: theme.colorScheme.onSurface.withValues(alpha: 0.6),
                      height: 1.47,
                    ),
                    textAlign: TextAlign.center,
                  ),
                  const SizedBox(height: 32),
                  ProfileFormFields(
                    controllers: _fields,
                    onSubmitted: _handleSave,
                  ),
                  const SizedBox(height: 32),
                  AppButton(
                    onPressed: _saving ? null : _handleSave,
                    isLoading: _saving,
                    child: const Text('Save and continue'),
                  ),
                  const SizedBox(height: 16),
                  AppTextButton(
                    onPressed: () =>
                        ref.read(authStateProvider.notifier).signOut(),
                    child: const Text('Sign out'),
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
