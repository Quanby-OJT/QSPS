import 'package:awesome_snackbar_content/awesome_snackbar_content.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/auth/presentation/utils/auth_error_message.dart';
import 'package:mobile/features/profile/presentation/providers/client_profile_provider.dart';
import 'package:mobile/features/profile/presentation/utils/profile_options.dart';
import 'package:mobile/features/profile/presentation/utils/profile_validation.dart';
import 'package:mobile/shared/utils/show_app_snack.dart';
import 'package:mobile/shared/widgets/app_button.dart';
import 'package:mobile/shared/widgets/app_text_field.dart';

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
  final _nameController = TextEditingController();
  final _mobileController = TextEditingController();
  final _birthDateController = TextEditingController();
  final _nationalityController = TextEditingController();
  final _genderController = TextEditingController();
  bool _genderIsOther = false;

  bool _saving = false;

  @override
  void initState() {
    super.initState();
    // Start from whatever the server already has, so a half-filled profile
    // does not make the user type everything again.
    final profile = ref.read(clientProfileProvider).value;
    final user = ref.read(currentUserProvider);
    _nameController.text = (profile?.name.isNotEmpty ?? false)
        ? profile!.name
        : (user?.name ?? '');
    _mobileController.text = profile?.mobile ?? '';
    _birthDateController.text = profile?.birthDate ?? '';
    _nationalityController.text = profile?.nationality ?? '';
    _genderController.text = profile?.gender ?? '';
    final gender = _genderController.text.trim();
    _genderIsOther =
        gender.isNotEmpty && !ProfileValidation.genderOptions.contains(gender);
    // Keeps the suggestion chips in step when the user types their own text.
    _genderController.addListener(() {
      if (mounted) setState(() {});
    });
  }

  @override
  void dispose() {
    _nameController.dispose();
    _mobileController.dispose();
    _birthDateController.dispose();
    _nationalityController.dispose();
    _genderController.dispose();
    super.dispose();
  }

  String _formatDate(DateTime date) {
    final month = date.month.toString().padLeft(2, '0');
    final day = date.day.toString().padLeft(2, '0');
    return '${date.year}-$month-$day';
  }

  Future<void> _pickBirthDate() async {
    final now = DateTime.now();
    final picked = await showDatePicker(
      context: context,
      initialDate: DateTime(now.year - 25, now.month, now.day),
      firstDate: DateTime(1900),
      lastDate: now,
    );
    if (picked == null || !mounted) return;
    setState(() => _birthDateController.text = _formatDate(picked));
  }

  Future<void> _handleSave() async {
    if (_saving) return;
    if (!_formKey.currentState!.validate()) return;

    setState(() => _saving = true);
    try {
      await ref
          .read(clientProfileProvider.notifier)
          .save(
            name: _nameController.text.trim(),
            mobile: ProfileValidation.normalizeMobile(_mobileController.text),
            birthDate: _birthDateController.text.trim(),
            nationality: _nationalityController.text.trim(),
            gender: _genderController.text.trim(),
          );
    } catch (error) {
      if (!mounted) return;
      showAppSnack(
        context,
        title: 'Could not save',
        message: authErrorMessage(error),
        type: ContentType.failure,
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
                  AppTextField(
                    controller: _nameController,
                    keyboardType: TextInputType.name,
                    textInputAction: TextInputAction.next,
                    autofillHints: const [AutofillHints.name],
                    labelText: 'Full name',
                    prefixIcon: const Icon(Icons.person_outline),
                    validator: ProfileValidation.name,
                  ),
                  const SizedBox(height: 12),
                  AppTextField(
                    controller: _mobileController,
                    keyboardType: TextInputType.phone,
                    inputFormatters: [
                      FilteringTextInputFormatter.allow(RegExp(r'[0-9+\- ]')),
                      TextInputFormatter.withFunction(
                        (oldValue, newValue) =>
                            RegExp(r'\d').allMatches(newValue.text).length > 15
                            ? oldValue
                            : newValue,
                      ),
                    ],
                    textInputAction: TextInputAction.next,
                    autofillHints: const [AutofillHints.telephoneNumber],
                    labelText: 'Mobile number',
                    hintText: '0917 123 4567',
                    prefixIcon: const Icon(Icons.phone_outlined),
                    validator: ProfileValidation.mobile,
                  ),
                  Padding(
                    padding: const EdgeInsets.only(top: 4),
                    child: Text(
                      'Philippine or international number.',
                      style: theme.textTheme.bodySmall?.copyWith(
                        color: theme.colorScheme.onSurface.withValues(
                          alpha: 0.6,
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(height: 12),
                  AppTextField(
                    controller: _birthDateController,
                    keyboardType: TextInputType.datetime,
                    textInputAction: TextInputAction.next,
                    labelText: 'Birth date',
                    hintText: 'YYYY-MM-DD',
                    prefixIcon: const Icon(Icons.cake_outlined),
                    suffixIcon: IconButton(
                      icon: const Icon(Icons.calendar_month_outlined),
                      onPressed: _pickBirthDate,
                    ),
                    validator: ProfileValidation.birthDate,
                  ),
                  const SizedBox(height: 12),
                  DropdownButtonFormField<String>(
                    initialValue: _nationalityController.text.trim().isEmpty
                        ? null
                        : _nationalityController.text.trim(),
                    isExpanded: true,
                    decoration: const InputDecoration(
                      labelText: 'Nationality',
                      prefixIcon: Icon(Icons.flag_outlined),
                    ),
                    items: [
                      for (final option in ProfileOptions.nationalitiesWith(
                        _nationalityController.text.trim(),
                      ))
                        DropdownMenuItem(value: option, child: Text(option)),
                    ],
                    validator: (_) => ProfileValidation.nationality(
                      _nationalityController.text,
                    ),
                    onChanged: (value) => setState(
                      () => _nationalityController.text = value ?? '',
                    ),
                  ),
                  const SizedBox(height: 12),
                  DropdownButtonFormField<String>(
                    initialValue: _genderIsOther
                        ? ProfileOptions.genderOther
                        : (ProfileValidation.genderOptions.contains(
                                _genderController.text.trim(),
                              )
                              ? _genderController.text.trim()
                              : null),
                    isExpanded: true,
                    decoration: const InputDecoration(
                      labelText: 'Gender',
                      prefixIcon: Icon(Icons.wc_outlined),
                    ),
                    items: [
                      for (final option in [
                        ...ProfileValidation.genderOptions,
                        ProfileOptions.genderOther,
                      ])
                        DropdownMenuItem(value: option, child: Text(option)),
                    ],
                    validator: (_) => _genderIsOther
                        ? null
                        : ProfileValidation.gender(_genderController.text),
                    onChanged: (value) => setState(() {
                      _genderIsOther = value == ProfileOptions.genderOther;
                      _genderController.text = _genderIsOther
                          ? ''
                          : (value ?? '');
                    }),
                  ),
                  if (_genderIsOther) ...[
                    const SizedBox(height: 12),
                    AppTextField(
                      controller: _genderController,
                      keyboardType: TextInputType.text,
                      textInputAction: TextInputAction.done,
                      labelText: 'Gender, in your own words',
                      prefixIcon: const Icon(Icons.edit_outlined),
                      validator: ProfileValidation.gender,
                      onFieldSubmitted: (_) => _handleSave(),
                    ),
                  ],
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
