import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/profile/data/client_profile.dart';
import 'package:mobile/features/profile/presentation/utils/profile_options.dart';
import 'package:mobile/features/profile/presentation/utils/profile_validation.dart';
import 'package:mobile/shared/widgets/app_text_field.dart';

/// The five profile values, trimmed and ready to send.
typedef ProfileFormValues = ({
  String name,
  String mobile,
  String birthDate,
  String nationality,
  String gender,
});

/// The text controllers behind [ProfileFormFields]. The screen owns them and
/// disposes them with [dispose].
class ProfileFormControllers {
  final name = TextEditingController();
  final mobile = TextEditingController();
  final birthDate = TextEditingController();
  final nationality = TextEditingController();
  final gender = TextEditingController();

  /// Starts the form from what the server already has.
  void fill(ClientProfile? profile, {String fallbackName = ''}) {
    name.text = (profile?.name.isNotEmpty ?? false)
        ? profile!.name
        : fallbackName;
    mobile.text = profile?.mobile ?? '';
    birthDate.text = profile?.birthDate ?? '';
    nationality.text = profile?.nationality ?? '';
    gender.text = profile?.gender ?? '';
  }

  /// The values as the server expects them: trimmed, the mobile number
  /// without spaces or dashes.
  ProfileFormValues values() => (
    name: name.text.trim(),
    mobile: ProfileValidation.normalizeMobile(mobile.text),
    birthDate: birthDate.text.trim(),
    nationality: nationality.text.trim(),
    gender: gender.text.trim(),
  );

  void dispose() {
    name.dispose();
    mobile.dispose();
    birthDate.dispose();
    nationality.dispose();
    gender.dispose();
  }
}

/// `YYYY-MM-DD`, as the profile stores birth dates.
String formatProfileDate(DateTime date) {
  final month = date.month.toString().padLeft(2, '0');
  final day = date.day.toString().padLeft(2, '0');
  return '${date.year}-$month-$day';
}

/// The profile form fields shared by "Complete your profile" and "Edit
/// profile": name, mobile number, birth date, nationality and gender, with
/// the same checks as the server.
class ProfileFormFields extends StatefulWidget {
  const ProfileFormFields({
    super.key,
    required this.controllers,
    this.onChanged,
    this.onSubmitted,
  });

  final ProfileFormControllers controllers;

  /// Called when a dropdown or the date picker changes a value (text fields
  /// report through their controllers).
  final VoidCallback? onChanged;

  /// Called when the last field is submitted from the keyboard.
  final VoidCallback? onSubmitted;

  @override
  State<ProfileFormFields> createState() => _ProfileFormFieldsState();
}

class _ProfileFormFieldsState extends State<ProfileFormFields> {
  late bool _genderIsOther;

  ProfileFormControllers get _c => widget.controllers;

  @override
  void initState() {
    super.initState();
    final gender = _c.gender.text.trim();
    _genderIsOther =
        gender.isNotEmpty && !ProfileValidation.genderOptions.contains(gender);
  }

  Future<void> _pickBirthDate() async {
    final now = DateTime.now();
    final current = DateTime.tryParse(_c.birthDate.text.trim());
    final picked = await showDatePicker(
      context: context,
      initialDate: current != null && !current.isAfter(now)
          ? current
          : DateTime(now.year - 25, now.month, now.day),
      firstDate: DateTime(1900),
      lastDate: now,
    );
    if (picked == null || !mounted) return;
    setState(() => _c.birthDate.text = formatProfileDate(picked));
    widget.onChanged?.call();
  }

  @override
  Widget build(BuildContext context) {
    final nationality = _c.nationality.text.trim();
    final gender = _c.gender.text.trim();

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        AppTextField(
          controller: _c.name,
          keyboardType: TextInputType.name,
          textInputAction: TextInputAction.next,
          autofillHints: const [AutofillHints.name],
          textCapitalization: TextCapitalization.words,
          labelText: 'Full name',
          prefixIcon: const Icon(Icons.person_outline),
          validator: ProfileValidation.name,
        ),
        const SizedBox(height: AppSpacing.s12),
        AppTextField(
          controller: _c.mobile,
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
          helperText: 'Philippine or international number.',
          validator: ProfileValidation.mobile,
        ),
        const SizedBox(height: AppSpacing.s12),
        AppTextField(
          controller: _c.birthDate,
          keyboardType: TextInputType.datetime,
          // The next two answers are drop-downs the keyboard cannot reach, so
          // the keyboard's action here sends the form; a missing answer is
          // then scrolled into view.
          textInputAction: TextInputAction.done,
          autofillHints: const [AutofillHints.birthday],
          onFieldSubmitted: (_) => widget.onSubmitted?.call(),
          labelText: 'Birth date',
          hintText: 'YYYY-MM-DD',
          prefixIcon: const Icon(Icons.cake_outlined),
          suffixIcon: IconButton(
            tooltip: 'Pick a date',
            icon: const Icon(Icons.calendar_month_outlined),
            onPressed: _pickBirthDate,
          ),
          validator: ProfileValidation.birthDate,
        ),
        const SizedBox(height: AppSpacing.s12),
        DropdownButtonFormField<String>(
          initialValue: nationality.isEmpty ? null : nationality,
          isExpanded: true,
          decoration: const InputDecoration(
            labelText: 'Nationality',
            prefixIcon: Icon(Icons.flag_outlined),
          ),
          items: [
            for (final option in ProfileOptions.nationalitiesWith(nationality))
              DropdownMenuItem(value: option, child: Text(option)),
          ],
          validator: (_) => ProfileValidation.nationality(_c.nationality.text),
          onChanged: (value) {
            setState(() => _c.nationality.text = value ?? '');
            widget.onChanged?.call();
          },
        ),
        const SizedBox(height: AppSpacing.s12),
        DropdownButtonFormField<String>(
          initialValue: _genderIsOther
              ? ProfileOptions.genderOther
              : (ProfileValidation.genderOptions.contains(gender)
                    ? gender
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
          validator: (_) =>
              _genderIsOther ? null : ProfileValidation.gender(_c.gender.text),
          onChanged: (value) {
            setState(() {
              _genderIsOther = value == ProfileOptions.genderOther;
              _c.gender.text = _genderIsOther ? '' : (value ?? '');
            });
            widget.onChanged?.call();
          },
        ),
        if (_genderIsOther) ...[
          const SizedBox(height: AppSpacing.s12),
          AppTextField(
            controller: _c.gender,
            keyboardType: TextInputType.text,
            textInputAction: TextInputAction.done,
            labelText: 'Gender, in your own words',
            prefixIcon: const Icon(Icons.edit_outlined),
            validator: ProfileValidation.gender,
            onFieldSubmitted: (_) => widget.onSubmitted?.call(),
          ),
        ],
      ],
    );
  }
}
