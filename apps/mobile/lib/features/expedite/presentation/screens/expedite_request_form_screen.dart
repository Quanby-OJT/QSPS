import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/widgets/offline_banner.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/bookings/data/booking_failures.dart';
import 'package:mobile/features/bookings/data/booking_format.dart';
import 'package:mobile/features/bookings/data/booking_models.dart';
import 'package:mobile/features/bookings/data/form_answers.dart';
import 'package:mobile/features/bookings/data/idempotency_key.dart';
import 'package:mobile/features/bookings/data/manila_time.dart';
import 'package:mobile/features/bookings/presentation/providers/bookings_providers.dart';
import 'package:mobile/features/bookings/presentation/widgets/questions/questionnaire_fields.dart';
import 'package:mobile/features/bookings/presentation/widgets/wizard_common.dart';
import 'package:mobile/features/expedite/data/expedite_models.dart';
import 'package:mobile/features/expedite/presentation/providers/expedite_providers.dart';
import 'package:mobile/features/expedite/presentation/screens/expedite_requests_screen.dart';
import 'package:mobile/shared/widgets/app_button.dart';
import 'package:mobile/shared/widgets/app_card.dart';
import 'package:mobile/shared/widgets/app_states.dart';
import 'package:mobile/shared/widgets/app_toast.dart';
import 'package:mobile/shared/layout/app_layout.dart';
import 'package:mobile/shared/widgets/app_text.dart';

/// Picks a file for the travel document. Tests replace this, because the
/// real picker needs the phone.
typedef TravelDocumentPicker = Future<PlatformFile?> Function();

final travelDocumentPickerProvider = Provider<TravelDocumentPicker>(
  (ref) => () async {
    final picked = await FilePicker.platform.pickFiles(
      type: FileType.custom,
      allowedExtensions: const ['pdf', 'jpg', 'jpeg', 'png'],
    );
    return picked?.files.single;
  },
);

/// Picks the date to ask for. Tests replace this, because the date picker
/// is a dialog of its own.
typedef ExpediteDatePicker =
    Future<String?> Function(BuildContext context, String? current);

final expediteDatePickerProvider = Provider<ExpediteDatePicker>(
  (ref) => _pickManilaDate,
);

Future<String?> _pickManilaDate(BuildContext context, String? current) async {
  final today = DateTime.parse(manilaDateKey(DateTime.now()));
  final initial = current == null ? today : DateTime.parse(current);
  final picked = await showDatePicker(
    context: context,
    firstDate: today,
    lastDate: today.add(const Duration(days: 365)),
    initialDate: initial.isBefore(today) ? today : initial,
    helpText: 'Date you need',
  );
  if (picked == null) return null;
  String two(int value) => value.toString().padLeft(2, '0');
  return '${picked.year}-${two(picked.month)}-${two(picked.day)}';
}

/// The content type the server expects for a picked file, or null when the
/// file is not a PDF, JPG or PNG.
String? travelDocumentContentType(String fileName) {
  final dot = fileName.lastIndexOf('.');
  final extension = dot == -1 ? '' : fileName.substring(dot + 1).toLowerCase();
  return switch (extension) {
    'pdf' => 'application/pdf',
    'jpg' || 'jpeg' => 'image/jpeg',
    'png' => 'image/png',
    _ => null,
  };
}

/// A new expedite request: the Service, the place, the date wanted, why, and
/// optionally a travel document. When BOQ has turned expedite requests off,
/// the screen says so and there is no form.
class ExpediteRequestFormScreen extends ConsumerWidget {
  const ExpediteRequestFormScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final enabled = ref.watch(expediteEnabledProvider);
    return Scaffold(
      appBar: AppBar(title: const AppText(AppString.requestAnExpedite)),
      body: SafeArea(
        child: switch (enabled) {
          AsyncData(:final value) when value.failed => ErrorState(
            message: value.failure!,
            onRetry: () => ref.invalidate(expediteEnabledProvider),
          ),
          AsyncData(:final value) when value.data != true => ListView(
            padding: contentPadding(context, vertical: AppSpacing.screen),
            children: const [ExpediteClosedNotice()],
          ),
          AsyncData() => const _ExpediteForm(),
          AsyncError() => ErrorState(
            message: 'Could not check whether expedite requests are open.',
            onRetry: () => ref.invalidate(expediteEnabledProvider),
          ),
          _ => const AppSkeletonList(
            semanticLabel: 'Loading the expedite form',
            itemCount: 3,
          ),
        },
      ),
    );
  }
}

class _ExpediteForm extends ConsumerStatefulWidget {
  const _ExpediteForm();

  @override
  ConsumerState<_ExpediteForm> createState() => _ExpediteFormState();
}

class _ExpediteFormState extends ConsumerState<_ExpediteForm> {
  final TextEditingController _reason = TextEditingController();

  BookableService? _service;
  BookableLocation? _location;
  String? _date;
  TravelDocument? _travelDocument;
  bool _uploading = false;
  String? _travelProblem;

  final Map<String, Object?> _answers = {};
  final Map<String, String> _fileNames = {};
  Map<String, String> _answerErrors = const {};
  final Set<int> _accepted = {};

  /// Shown under each field after the first try to send.
  bool _showErrors = false;
  bool _sending = false;
  String? _problem;

  /// Kept for a retry after a lost answer, so it is not sent twice.
  String? _retryKey;

  @override
  void dispose() {
    _reason.dispose();
    super.dispose();
  }

  void _pickService(BookableService? service) {
    setState(() {
      _service = service;
      _answers.clear();
      _fileNames.clear();
      _answerErrors = const {};
      _accepted.clear();
    });
  }

  Future<void> _pickDate() async {
    final picked = await ref.read(expediteDatePickerProvider)(context, _date);
    if (picked != null && mounted) setState(() => _date = picked);
  }

  Future<void> _attach() async {
    setState(() => _travelProblem = null);
    final file = await ref.read(travelDocumentPickerProvider)();
    if (file == null || !mounted) return;
    final path = file.path;
    final contentType = travelDocumentContentType(file.name);
    if (path == null || contentType == null) {
      setState(() => _travelProblem = 'Upload a PDF, JPG or PNG file');
      return;
    }
    if (file.size > kFormUploadMaxBytes) {
      setState(() => _travelProblem = 'Files can be at most 5 MB');
      return;
    }
    setState(() => _uploading = true);
    try {
      final upload = await ref
          .read(expediteRepositoryProvider)
          .uploadTravelDocument(
            path: path,
            fileName: file.name,
            contentType: contentType,
          );
      if (!mounted) return;
      setState(
        () => _travelDocument = TravelDocument(
          fileKey: upload.fileKey,
          fileName: upload.fileName,
        ),
      );
    } on BookingFailure catch (failure) {
      if (mounted) setState(() => _travelProblem = failure.message);
    } finally {
      if (mounted) setState(() => _uploading = false);
    }
  }

  Future<void> _submit(ExpediteServiceTerms? terms) async {
    // Read-only offline mode (R023): saving needs the server.
    if (!ensureOnline(context)) return;
    setState(() {
      _showErrors = true;
      _problem = null;
    });
    final service = _service;
    final location = _location;
    final date = _date;
    final reasonError = checkExpediteReason(_reason.text);

    final form = terms?.form;
    AnswerCheck? answers;
    if (form != null) {
      answers = checkFormAnswers(form.fields, _answers);
      setState(() => _answerErrors = answers!.fieldErrors);
    }
    final missingPolicy =
        terms?.policies.any(
          (policy) =>
              policy.requiresAcceptance && !_accepted.contains(policy.id),
        ) ??
        false;

    if (service == null ||
        location == null ||
        date == null ||
        reasonError != null ||
        terms == null ||
        (answers != null && !answers.isOk) ||
        missingPolicy ||
        _uploading) {
      AppToast.warning(context, 'Some details need fixing before you send.');
      return;
    }

    final key = _retryKey ?? newIdempotencyKey();
    setState(() => _sending = true);
    try {
      await ref
          .read(expediteRepositoryProvider)
          .submit(
            ExpediteDraft(
              serviceId: service.id,
              locationId: location.id,
              requestedDate: date,
              reason: _reason.text,
              travelDocument: _travelDocument,
              formTemplateId: form?.formTemplateId,
              answers: answers?.answers,
              acceptedPolicyDocumentIds: _accepted.toList(),
            ),
            idempotencyKey: key,
          );
      _retryKey = null;
      ref.invalidate(myExpediteRequestsProvider);
      if (!mounted) return;
      AppToast.success(
        context,
        'BOQ staff will review it. You will be notified of the decision.',
        title: 'Request sent',
      );
      context.pop();
    } on BookingFormFailure catch (failure) {
      _retryKey = null;
      if (!mounted) return;
      setState(() {
        _answerErrors = failure.fieldErrors;
        _problem = failure.message;
      });
      if (failure.formChanged) {
        ref.invalidate(expediteTermsProvider(service.id));
      }
    } on BookingNetworkFailure catch (failure) {
      // The request may have arrived: the retry carries the same key.
      _retryKey = key;
      if (mounted) setState(() => _problem = failure.message);
    } on BookingFailure catch (failure) {
      _retryKey = null;
      if (!mounted) return;
      setState(() => _problem = failure.message);
      // Turned off while the form was open: show the closed notice.
      if (failure.status == 409) ref.invalidate(expediteEnabledProvider);
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final services = ref.watch(availableServicesProvider);
    final locations = ref.watch(availableLocationsProvider);
    final service = _service;
    final terms = service == null
        ? null
        : ref.watch(expediteTermsProvider(service.id));
    final loadedTerms = terms?.value?.data;
    final reasonError = _showErrors ? checkExpediteReason(_reason.text) : null;

    return ListView(
      padding: contentPadding(context, vertical: AppSpacing.screen),
      children: [
        AppText(
          AppString.askForADateThatHas,
          style: theme.textTheme.bodyMedium?.copyWith(
            color: theme.colorScheme.onSurfaceVariant,
          ),
        ),
        const SizedBox(height: AppSpacing.s16),
        if (_problem != null) ...[
          ProblemBanner(title: 'Nothing was sent yet.', message: _problem!),
          const SizedBox(height: AppSpacing.s16),
        ],
        _Choice<BookableService>(
          label: 'Service *',
          lookup: services,
          value: _service,
          itemLabel: (s) => '${s.name} · ${formatPesos(s.feeCentavos)}',
          idOf: (s) => s.id,
          onChanged: _pickService,
          onRetry: () => ref.invalidate(availableServicesProvider),
          error: _showErrors && _service == null ? 'Choose a service' : null,
        ),
        _Choice<BookableLocation>(
          label: 'Location *',
          lookup: locations,
          value: _location,
          itemLabel: (l) => l.name,
          idOf: (l) => l.id,
          onChanged: (value) => setState(() => _location = value),
          onRetry: () => ref.invalidate(availableLocationsProvider),
          error: _showErrors && _location == null ? 'Choose a location' : null,
        ),
        _FieldLabel('Date you need *'),
        OutlinedButton.icon(
          key: const ValueKey('expedite-date'),
          onPressed: _pickDate,
          style: OutlinedButton.styleFrom(
            minimumSize: const Size.fromHeight(AppSizes.minTapTarget),
            alignment: Alignment.centerLeft,
          ),
          icon: const Icon(Icons.event_outlined),
          label: Text(_date == null ? 'Choose a date' : dateLabel(_date!)),
        ),
        _FieldError(_showErrors && _date == null ? 'Choose a date' : null),
        const SizedBox(height: AppSpacing.s16),
        _FieldLabel('Why do you need this date? *'),
        TextField(
          key: const ValueKey('expedite-reason'),
          controller: _reason,
          minLines: 3,
          maxLines: 6,
          maxLength: kMaxExpediteReasonLength,
          textCapitalization: TextCapitalization.sentences,
          onChanged: (_) {
            if (_showErrors) setState(() {});
          },
          decoration: InputDecoration(
            border: const OutlineInputBorder(),
            hintText: 'For example: my flight leaves on this date.',
            errorText: reasonError == null ? null : '',
            errorStyle: AppTypography.hiddenErrorStyle,
          ),
        ),
        _FieldError(reasonError),
        const SizedBox(height: AppSpacing.s8),
        _TravelDocumentField(
          document: _travelDocument,
          uploading: _uploading,
          problem: _travelProblem,
          onAttach: _attach,
          onRemove: () => setState(() => _travelDocument = null),
        ),
        const SizedBox(height: AppSpacing.s16),
        if (terms != null)
          switch (terms) {
            AsyncData(:final value) when value.failed => ErrorState(
              compact: true,
              message: value.failure!,
              onRetry: () => ref.invalidate(expediteTermsProvider(service!.id)),
            ),
            AsyncData(:final value) => _Terms(
              serviceId: service!.id,
              terms: value.data!,
              answers: _answers,
              answerErrors: _answerErrors,
              fileNames: _fileNames,
              accepted: _accepted,
              showErrors: _showErrors,
              onAnswer: (id, answer) => setState(() => _answers[id] = answer),
              onFile: (id, upload) => setState(() {
                _answers[id] = upload.fileKey;
                _fileNames['${service.id}:$id'] = upload.fileName;
              }),
              onAccept: (id, accepted) => setState(() {
                accepted ? _accepted.add(id) : _accepted.remove(id);
              }),
            ),
            AsyncError() => ErrorState(
              compact: true,
              message: 'The questions for this service could not be loaded.',
              onRetry: () => ref.invalidate(expediteTermsProvider(service!.id)),
            ),
            _ => const SkeletonCard(lines: 3, showChip: false),
          },
        const SizedBox(height: AppSpacing.s16),
        AppButton(
          onPressed: _sending || (service != null && loadedTerms == null)
              ? null
              : () => _submit(loadedTerms),
          isLoading: _sending,
          icon: Icons.send_outlined,
          child: const AppText(AppString.sendRequest),
        ),
      ],
    );
  }
}

class _FieldLabel extends StatelessWidget {
  const _FieldLabel(this.text);

  final String text;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Padding(
      padding: const EdgeInsets.only(bottom: AppSpacing.s8),
      child: Text(
        text,
        style: theme.textTheme.bodyMedium?.copyWith(
          fontWeight: FontWeight.w600,
        ),
      ),
    );
  }
}

class _FieldError extends StatelessWidget {
  const _FieldError(this.error);

  final String? error;

  @override
  Widget build(BuildContext context) {
    final message = error;
    if (message == null) return const SizedBox.shrink();
    final theme = Theme.of(context);
    return Padding(
      padding: const EdgeInsets.only(top: AppSpacing.s4),
      child: Text(
        message,
        style: theme.textTheme.bodySmall?.copyWith(
          color: theme.colorScheme.error,
        ),
      ),
    );
  }
}

/// A dropdown over a list that loads, with its own loading and retry.
class _Choice<T> extends StatelessWidget {
  const _Choice({
    required this.label,
    required this.lookup,
    required this.value,
    required this.itemLabel,
    required this.idOf,
    required this.onChanged,
    required this.onRetry,
    required this.error,
  });

  final String label;
  final AsyncValue<Lookup<List<T>>> lookup;
  final T? value;
  final String Function(T item) itemLabel;
  final int Function(T item) idOf;
  final ValueChanged<T?> onChanged;
  final VoidCallback onRetry;
  final String? error;

  @override
  Widget build(BuildContext context) {
    final items = lookup.value?.data;
    Widget field;
    if (lookup.isLoading && items == null) {
      field = const AppSkeleton(height: AppSizes.buttonHeight);
    } else if (items == null) {
      field = ErrorState(
        compact: true,
        message: lookup.value?.failure ?? 'This list could not be loaded.',
        onRetry: onRetry,
      );
    } else {
      final current = value;
      final selectedId = current == null ? null : idOf(current);
      field = DropdownButtonFormField<int>(
        initialValue: selectedId,
        isExpanded: true,
        decoration: InputDecoration(
          border: const OutlineInputBorder(),
          errorText: error == null ? null : '',
          errorStyle: AppTypography.hiddenErrorStyle,
        ),
        hint: Text(
          context.l10n.chooseField(label.replaceAll(' *', '').toLowerCase()),
        ),
        items: [
          for (final item in items)
            DropdownMenuItem<int>(
              value: idOf(item),
              child: Text(itemLabel(item), overflow: TextOverflow.ellipsis),
            ),
        ],
        onChanged: (id) => onChanged(
          id == null ? null : items.firstWhere((item) => idOf(item) == id),
        ),
      );
    }
    return Padding(
      padding: const EdgeInsets.only(bottom: AppSpacing.s16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [_FieldLabel(label), field, _FieldError(error)],
      ),
    );
  }
}

class _TravelDocumentField extends StatelessWidget {
  const _TravelDocumentField({
    required this.document,
    required this.uploading,
    required this.problem,
    required this.onAttach,
    required this.onRemove,
  });

  final TravelDocument? document;
  final bool uploading;
  final String? problem;
  final VoidCallback onAttach;
  final VoidCallback onRemove;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final attached = document;
    return AppCard(
      padding: const EdgeInsets.all(AppSpacing.s16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          AppText(
            AppString.travelDocumentOptional,
            style: theme.textTheme.bodyMedium?.copyWith(
              fontWeight: FontWeight.w600,
            ),
          ),
          const SizedBox(height: AppSpacing.s4),
          AppText(
            AppString.aTicketOrItineraryHelpsStaff,
            style: theme.textTheme.bodySmall?.copyWith(
              color: theme.colorScheme.onSurfaceVariant,
            ),
          ),
          const SizedBox(height: AppSpacing.s8),
          if (uploading)
            const Row(
              children: [
                SizedBox.square(
                  dimension: AppSizes.iconSmall,
                  child: CircularProgressIndicator(strokeWidth: 2),
                ),
                SizedBox(width: AppSpacing.s8),
                AppText(AppString.uploading),
              ],
            )
          else if (attached != null)
            Row(
              children: [
                const Icon(Icons.attach_file, size: AppSizes.iconSmall),
                const SizedBox(width: AppSpacing.s4),
                Expanded(child: Text(attached.fileName)),
                TextButton(
                  onPressed: onRemove,
                  child: const AppText(AppString.remove),
                ),
              ],
            )
          else
            OutlinedButton.icon(
              onPressed: onAttach,
              style: OutlinedButton.styleFrom(
                minimumSize: const Size.fromHeight(AppSizes.minTapTarget),
              ),
              icon: const Icon(Icons.upload_file_outlined),
              label: const AppText(AppString.attachATravelDocument),
            ),
          _FieldError(problem),
        ],
      ),
    );
  }
}

/// The Service's questionnaire and policies.
class _Terms extends StatelessWidget {
  const _Terms({
    required this.serviceId,
    required this.terms,
    required this.answers,
    required this.answerErrors,
    required this.fileNames,
    required this.accepted,
    required this.showErrors,
    required this.onAnswer,
    required this.onFile,
    required this.onAccept,
  });

  final int serviceId;
  final ExpediteServiceTerms terms;
  final Map<String, Object?> answers;
  final Map<String, String> answerErrors;
  final Map<String, String> fileNames;
  final Set<int> accepted;
  final bool showErrors;
  final void Function(String fieldId, Object? value) onAnswer;
  final void Function(String fieldId, FormUpload upload) onFile;
  final void Function(int policyId, bool accepted) onAccept;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final form = terms.form;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (form != null) ...[
          AppText(
            AppString.questionsForThisService,
            style: theme.textTheme.titleMedium?.copyWith(
              fontWeight: FontWeight.w700,
            ),
          ),
          const SizedBox(height: AppSpacing.s12),
          QuestionnaireFields(
            serviceId: serviceId,
            form: form,
            answers: answers,
            errors: answerErrors,
            fileNames: fileNames,
            onChanged: onAnswer,
            onFileUploaded: onFile,
          ),
        ],
        for (final policy in terms.policies)
          Padding(
            padding: const EdgeInsets.only(bottom: AppSpacing.s12),
            child: AppCard(
              padding: const EdgeInsets.all(AppSpacing.s16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text(
                    policy.title,
                    style: theme.textTheme.bodyLarge?.copyWith(
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                  const SizedBox(height: AppSpacing.s8),
                  for (final paragraph in policy.paragraphs)
                    Padding(
                      padding: const EdgeInsets.only(bottom: AppSpacing.s8),
                      child: Text(paragraph, style: theme.textTheme.bodyMedium),
                    ),
                  if (policy.requiresAcceptance) ...[
                    CheckboxListTile(
                      contentPadding: EdgeInsets.zero,
                      controlAffinity: ListTileControlAffinity.leading,
                      value: accepted.contains(policy.id),
                      onChanged: (value) => onAccept(policy.id, value ?? false),
                      title: Text(
                        context.l10n.iHaveReadAndAccept(policy.title),
                      ),
                    ),
                    _FieldError(
                      showErrors && !accepted.contains(policy.id)
                          ? 'Accept this policy to send the request'
                          : null,
                    ),
                  ],
                ],
              ),
            ),
          ),
      ],
    );
  }
}
