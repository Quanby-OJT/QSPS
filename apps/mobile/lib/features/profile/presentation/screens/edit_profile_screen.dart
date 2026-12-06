import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/network/network_status.dart';
import 'package:mobile/core/widgets/offline_banner.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/profile/data/account_failure.dart';
import 'package:mobile/features/profile/data/client_profile.dart';
import 'package:mobile/features/profile/data/profile_repository.dart';
import 'package:mobile/features/profile/presentation/providers/client_profile_provider.dart';
import 'package:mobile/features/profile/presentation/widgets/profile_form_fields.dart';
import 'package:mobile/shared/widgets/app_button.dart';
import 'package:mobile/shared/widgets/app_card.dart';
import 'package:mobile/shared/widgets/app_dialog.dart';
import 'package:mobile/shared/widgets/app_states.dart';
import 'package:mobile/shared/widgets/app_toast.dart';
import 'package:mobile/shared/widgets/app_form.dart';
import 'package:mobile/shared/widgets/app_text.dart';

/// The profile as the server has it now, for the edit form.
///
/// Fetched on its own rather than by refreshing the app-wide profile: that
/// one gates the whole app, and reloading it would briefly send the user to
/// the start screen.
final editableProfileProvider = FutureProvider.autoDispose<ClientProfile>(
  (ref) => ref.read(profileRepositoryProvider).getProfile(),
  retry: (_, _) => null,
);

/// Edit the five profile fields. Same rules as the server; the email address
/// is shown but cannot be changed here.
class EditProfileScreen extends ConsumerWidget {
  const EditProfileScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final state = ref.watch(editableProfileProvider);

    return switch (state) {
      AsyncData(:final value) => _EditProfileForm(profile: value),
      AsyncError(:final error) => Scaffold(
        appBar: AppBar(title: const AppText(AppString.editProfile)),
        body: ErrorState(
          title: 'Could not load your profile',
          message: accountFailureFrom(error).message,
          onRetry: () => ref.invalidate(editableProfileProvider),
        ),
      ),
      _ => Scaffold(
        appBar: AppBar(title: const AppText(AppString.editProfile)),
        body: const AppSkeletonList(
          semanticLabel: 'Loading your profile',
          itemCount: 5,
        ),
      ),
    };
  }
}

class _EditProfileForm extends ConsumerStatefulWidget {
  const _EditProfileForm({required this.profile});

  final ClientProfile profile;

  @override
  ConsumerState<_EditProfileForm> createState() => _EditProfileFormState();
}

class _EditProfileFormState extends ConsumerState<_EditProfileForm> {
  final _formKey = GlobalKey<FormState>();
  final _fields = ProfileFormControllers();
  late final ProfileFormValues _initial;
  bool _saving = false;
  bool _saved = false;

  @override
  void initState() {
    super.initState();
    _fields.fill(widget.profile);
    _initial = _fields.values();
  }

  @override
  void dispose() {
    _fields.dispose();
    super.dispose();
  }

  bool get _dirty => _fields.values() != _initial;

  Future<void> _save() async {
    // Read-only offline mode (R023): saving needs the server.
    if (!ensureOnline(context)) return;
    if (_saving) return;
    FocusScope.of(context).unfocus();
    if (!AppForm.validateAndReveal(_formKey)) return;
    if (!_dirty) {
      AppToast.info(context, 'Nothing to save: your profile is unchanged.');
      return;
    }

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
      if (!mounted) return;
      _saved = true;
      AppToast.success(
        context,
        values.mobile != _initial.mobile
            ? 'Profile saved. Verify your new mobile number to get SMS.'
            : 'Profile saved.',
      );
      context.pop(true);
    } catch (error) {
      if (!mounted) return;
      AppToast.error(
        context,
        accountFailureFrom(
          error,
          byStatus: const {409: AccountErrorText.profileMobileLocked},
        ).message,
        title: 'Not saved',
      );
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  Future<void> _confirmDiscard() async {
    final discard = await AppDialog.confirm(
      context,
      title: 'Discard changes?',
      message: 'Your changes to your profile have not been saved.',
      confirmLabel: 'Discard',
      cancelLabel: 'Keep editing',
      destructive: true,
    );
    if (discard && mounted) {
      _saved = true;
      context.pop();
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final email = widget.profile.email;

    return PopScope(
      canPop: _saved || !_dirty,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) _confirmDiscard();
      },
      child: Scaffold(
        appBar: AppBar(title: const AppText(AppString.editProfile)),
        body: SafeArea(
          child: Center(
            child: ConstrainedBox(
              constraints: const BoxConstraints(
                maxWidth: AppSizes.maxContentWidth,
              ),
              child: SingleChildScrollView(
                padding: const EdgeInsets.all(AppSpacing.screen),
                child: AppForm(
                  formKey: _formKey,
                  onChanged: () => setState(() {}),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      AppCard(
                        margin: EdgeInsets.zero,
                        padding: const EdgeInsets.all(AppSpacing.s16),
                        child: Row(
                          children: [
                            Icon(
                              Icons.email_outlined,
                              color: theme.colorScheme.primary,
                            ),
                            const SizedBox(width: AppSpacing.s12),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  AppText(
                                    AppString.email,
                                    style: theme.textTheme.labelMedium
                                        ?.copyWith(
                                          color: theme
                                              .colorScheme
                                              .onSurfaceVariant,
                                        ),
                                  ),
                                  Text(
                                    email ?? 'No email on this account',
                                    style: theme.textTheme.bodyLarge,
                                  ),
                                ],
                              ),
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(height: AppSpacing.s8),
                      AppText(
                        AppString.yourEmailAddressIsHowYou,
                        style: theme.textTheme.bodySmall?.copyWith(
                          color: theme.colorScheme.onSurfaceVariant,
                        ),
                      ),
                      const SizedBox(height: AppSpacing.s24),
                      ProfileFormFields(
                        controllers: _fields,
                        onChanged: () => setState(() {}),
                        onSubmitted: _save,
                      ),
                      const SizedBox(height: AppSpacing.s32),
                      AppButton(
                        onPressed: _saving || ref.watch(isOfflineProvider)
                            ? null
                            : _save,
                        isLoading: _saving,
                        child: const AppText(AppString.saveChanges),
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
