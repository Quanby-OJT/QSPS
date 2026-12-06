import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/bookings/data/booking_failures.dart';
import 'package:mobile/features/bookings/data/form_answers.dart';
import 'package:mobile/features/bookings/presentation/providers/bookings_providers.dart';
import 'package:mobile/features/bookings/presentation/widgets/questions/question_field_data.dart';
import 'package:mobile/features/bookings/presentation/widgets/questions/question_scaffold.dart';
import 'package:mobile/shared/widgets/app_text_field.dart';
import 'package:mobile/shared/widgets/app_text.dart';

String _textOf(Object? value) =>
    value is String || value is num ? value.toString() : '';

/// `text`: a free-text answer of up to 1000 characters.
class TextQuestion extends StatefulWidget {
  const TextQuestion({super.key, required this.data});

  final QuestionFieldData data;

  @override
  State<TextQuestion> createState() => _TextQuestionState();
}

class _TextQuestionState extends State<TextQuestion> {
  late final TextEditingController _controller = TextEditingController(
    text: _textOf(widget.data.value),
  );

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final data = widget.data;
    return QuestionScaffold(
      field: data.field,
      error: data.error,
      child: TextField(
        controller: _controller,
        maxLength: kMaxTextAnswerLength,
        maxLines: null,
        textCapitalization: TextCapitalization.sentences,
        scrollPadding: AppTextField.defaultScrollPadding,
        onTapOutside: (_) => FocusScope.of(context).unfocus(),
        decoration: questionInputDecoration(hasError: data.error != null),
        onChanged: data.onChanged,
      ),
    );
  }
}

/// `number`: a number, whole or decimal.
class NumberQuestion extends StatefulWidget {
  const NumberQuestion({super.key, required this.data});

  final QuestionFieldData data;

  @override
  State<NumberQuestion> createState() => _NumberQuestionState();
}

class _NumberQuestionState extends State<NumberQuestion> {
  late final TextEditingController _controller = TextEditingController(
    text: _textOf(widget.data.value),
  );

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final data = widget.data;
    return QuestionScaffold(
      field: data.field,
      error: data.error,
      child: TextField(
        controller: _controller,
        keyboardType: const TextInputType.numberWithOptions(
          decimal: true,
          signed: true,
        ),
        inputFormatters: [
          FilteringTextInputFormatter.allow(RegExp(r'[0-9.\-]')),
        ],
        textInputAction: TextInputAction.done,
        scrollPadding: AppTextField.defaultScrollPadding,
        onTapOutside: (_) => FocusScope.of(context).unfocus(),
        decoration: questionInputDecoration(hasError: data.error != null),
        // A number when it reads as one; the typed text otherwise, so the
        // check can say "Enter a number".
        onChanged: (text) => data.onChanged(
          text.trim().isEmpty ? null : (num.tryParse(text.trim()) ?? text),
        ),
      ),
    );
  }
}

/// `date`: a calendar date, kept as YYYY-MM-DD.
class DateQuestion extends StatefulWidget {
  const DateQuestion({super.key, required this.data});

  final QuestionFieldData data;

  @override
  State<DateQuestion> createState() => _DateQuestionState();
}

class _DateQuestionState extends State<DateQuestion> {
  late final TextEditingController _controller = TextEditingController(
    text: _textOf(widget.data.value),
  );

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  String _two(int value) => value.toString().padLeft(2, '0');

  Future<void> _pick() async {
    final current = _controller.text;
    final parsed = isRealDate(current) ? DateTime.parse(current) : null;
    final picked = await showDatePicker(
      context: context,
      initialDate: parsed ?? DateTime.now(),
      firstDate: DateTime(1900),
      lastDate: DateTime(2100),
    );
    if (picked == null) return;
    final text =
        '${picked.year.toString().padLeft(4, '0')}-'
        '${_two(picked.month)}-${_two(picked.day)}';
    _controller.text = text;
    widget.data.onChanged(text);
  }

  @override
  Widget build(BuildContext context) {
    final data = widget.data;
    return QuestionScaffold(
      field: data.field,
      error: data.error,
      child: TextField(
        controller: _controller,
        readOnly: true,
        onTap: _pick,
        scrollPadding: AppTextField.defaultScrollPadding,
        decoration: questionInputDecoration(
          hasError: data.error != null,
          hintText: 'Choose a date',
          suffixIcon: const Icon(Icons.calendar_today_outlined),
        ),
      ),
    );
  }
}

/// `yes_no`: two choices.
class YesNoQuestion extends StatelessWidget {
  const YesNoQuestion({super.key, required this.data});

  final QuestionFieldData data;

  @override
  Widget build(BuildContext context) {
    final value = data.value;
    return QuestionScaffold(
      field: data.field,
      error: data.error,
      child: SegmentedButton<bool>(
        emptySelectionAllowed: true,
        showSelectedIcon: false,
        segments: const [
          ButtonSegment(value: true, label: AppText(AppString.yes)),
          ButtonSegment(value: false, label: AppText(AppString.no)),
        ],
        selected: value is bool ? {value} : <bool>{},
        onSelectionChanged: (selection) =>
            data.onChanged(selection.isEmpty ? null : selection.first),
      ),
    );
  }
}

/// `single_choice`: one of the listed options.
class SingleChoiceQuestion extends StatelessWidget {
  const SingleChoiceQuestion({super.key, required this.data});

  final QuestionFieldData data;

  @override
  Widget build(BuildContext context) {
    return QuestionScaffold(
      field: data.field,
      error: data.error,
      child: Wrap(
        spacing: AppSpacing.s8,
        runSpacing: AppSpacing.s8,
        children: [
          for (final option in data.field.options)
            ChoiceChip(
              label: Text(option),
              selected: data.value == option,
              onSelected: (selected) =>
                  data.onChanged(selected ? option : null),
            ),
        ],
      ),
    );
  }
}

/// `multiple_choice`: any of the listed options.
class MultipleChoiceQuestion extends StatelessWidget {
  const MultipleChoiceQuestion({super.key, required this.data});

  final QuestionFieldData data;

  @override
  Widget build(BuildContext context) {
    final raw = data.value;
    final chosen = raw is List
        ? [
            for (final item in raw)
              if (item is String) item,
          ]
        : <String>[];
    return QuestionScaffold(
      field: data.field,
      error: data.error,
      child: Wrap(
        spacing: AppSpacing.s8,
        runSpacing: AppSpacing.s8,
        children: [
          for (final option in data.field.options)
            FilterChip(
              label: Text(option),
              selected: chosen.contains(option),
              onSelected: (selected) {
                final next = [...chosen];
                if (selected) {
                  next.add(option);
                } else {
                  next.remove(option);
                }
                data.onChanged(next);
              },
            ),
        ],
      ),
    );
  }
}

/// `file`: a PDF, JPG or PNG up to 5 MB, uploaded as soon as it is chosen. The
/// answer holds the stored file's key.
class FileQuestion extends ConsumerStatefulWidget {
  const FileQuestion({super.key, required this.data});

  final QuestionFieldData data;

  @override
  ConsumerState<FileQuestion> createState() => _FileQuestionState();
}

class _FileQuestionState extends ConsumerState<FileQuestion> {
  bool _uploading = false;
  String? _problem;

  static const _extensions = ['pdf', 'jpg', 'jpeg', 'png'];

  String? _contentTypeFor(String fileName) {
    final dot = fileName.lastIndexOf('.');
    final extension = dot == -1
        ? ''
        : fileName.substring(dot + 1).toLowerCase();
    switch (extension) {
      case 'pdf':
        return 'application/pdf';
      case 'jpg':
      case 'jpeg':
        return 'image/jpeg';
      case 'png':
        return 'image/png';
    }
    return null;
  }

  Future<void> _choose() async {
    setState(() => _problem = null);
    final picked = await FilePicker.platform.pickFiles(
      type: FileType.custom,
      allowedExtensions: _extensions,
    );
    final file = picked?.files.single;
    if (file == null) return;

    final path = file.path;
    final contentType = _contentTypeFor(file.name);
    if (path == null || contentType == null) {
      setState(() => _problem = 'Upload a PDF, JPG or PNG file');
      return;
    }
    // Checked here for a quick answer; the server checks the content again.
    if (file.size > kFormUploadMaxBytes) {
      setState(() => _problem = 'Files can be at most 5 MB');
      return;
    }

    setState(() => _uploading = true);
    try {
      final upload = await ref
          .read(bookingsRepositoryProvider)
          .uploadFormFile(
            path: path,
            fileName: file.name,
            contentType: contentType,
          );
      if (!mounted) return;
      widget.data.onFileUploaded(upload);
    } on BookingFailure catch (failure) {
      if (!mounted) return;
      setState(() => _problem = failure.message);
    } finally {
      if (mounted) setState(() => _uploading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final data = widget.data;
    final theme = Theme.of(context);
    final value = data.value;
    final attached = value is String && value.isNotEmpty;

    return QuestionScaffold(
      field: data.field,
      error: data.error,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          AppText(
            AppString.pdfJpgOrPngUpTo,
            style: theme.textTheme.bodySmall?.copyWith(
              color: theme.colorScheme.onSurfaceVariant,
            ),
          ),
          const SizedBox(height: AppSpacing.s8),
          if (_uploading)
            const Row(
              children: [
                SizedBox(
                  height: AppSizes.iconSmall,
                  width: AppSizes.iconSmall,
                  child: CircularProgressIndicator(strokeWidth: 2),
                ),
                SizedBox(width: AppSpacing.s8),
                AppText(AppString.uploading),
              ],
            )
          else if (attached)
            Row(
              children: [
                const Icon(Icons.attach_file, size: AppSizes.iconSmall),
                const SizedBox(width: AppSpacing.s4),
                Expanded(
                  child: Text(
                    data.fileName ?? 'Your file',
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
                TextButton(
                  onPressed: () => data.onChanged(null),
                  child: const AppText(AppString.remove),
                ),
              ],
            )
          else
            OutlinedButton.icon(
              onPressed: _choose,
              icon: const Icon(Icons.upload_file),
              label: const AppText(AppString.chooseAFile),
            ),
          if (_problem != null) ...[
            const SizedBox(height: AppSpacing.s4),
            QuestionError(message: _problem!),
          ],
        ],
      ),
    );
  }
}
