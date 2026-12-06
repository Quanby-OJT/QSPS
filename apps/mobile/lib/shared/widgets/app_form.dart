import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:mobile/core/theme/app_styles.dart';

/// A form built from `AppTextField`s.
///
/// - Wraps the fields in an [AutofillGroup] so password managers fill and
///   save the email and password together.
/// - [validateAndReveal] checks every field and, when one is wrong, scrolls
///   the first wrong field into view and puts the cursor in it.
///
/// ```dart
/// final _formKey = GlobalKey<FormState>();
/// AppForm(formKey: _formKey, child: Column(children: [...]));
///
/// if (!AppForm.validateAndReveal(_formKey)) return;
/// ```
class AppForm extends StatelessWidget {
  const AppForm({
    super.key,
    required this.formKey,
    required this.child,
    this.onChanged,
  });

  final GlobalKey<FormState> formKey;
  final Widget child;

  /// Called whenever any field in the form changes (see [Form.onChanged]).
  final VoidCallback? onChanged;

  /// Checks every field. When one or more are wrong, the one nearest the top
  /// of the screen is scrolled into view and focused. True when all are fine.
  static bool validateAndReveal(GlobalKey<FormState> formKey) {
    final form = formKey.currentState;
    if (form == null) return false;
    final invalid = form.validateGranularly();
    if (invalid.isEmpty) return true;

    final first = _topmost(invalid);
    if (first != null) reveal(first.context);
    return false;
  }

  /// Scrolls the field at [fieldContext] into view and puts the cursor in its
  /// text input, if it has one. For forms that check their answers
  /// themselves (the booking questions) rather than through a [Form].
  static void reveal(BuildContext fieldContext) {
    Scrollable.ensureVisible(
      fieldContext,
      alignment: 0.1,
      duration: MediaQuery.maybeDisableAnimationsOf(fieldContext) ?? false
          ? Duration.zero
          : AppMotion.durationStandard,
      curve: AppMotion.enterCurve,
    );
    _focusField(fieldContext);
  }

  /// Tells the system the form was sent, so a password manager offers to
  /// save what was typed. Call after a successful sign-in or sign-up.
  static void finishAutofill() => TextInput.finishAutofillContext();

  static FormFieldState<Object?>? _topmost(
    Set<FormFieldState<Object?>> fields,
  ) {
    FormFieldState<Object?>? best;
    var bestTop = double.infinity;
    for (final field in fields) {
      final box = field.context.findRenderObject();
      if (box is! RenderBox || !box.attached) continue;
      final top = box.localToGlobal(Offset.zero).dy;
      if (top < bestTop) {
        bestTop = top;
        best = field;
      }
    }
    return best ?? (fields.isEmpty ? null : fields.first);
  }

  /// Focuses the text input inside a form field.
  static void _focusField(BuildContext fieldContext) {
    FocusNode? node;
    void visit(Element element) {
      if (node != null) return;
      final widget = element.widget;
      if (widget is EditableText) {
        node = widget.focusNode;
        return;
      }
      element.visitChildren(visit);
    }

    (fieldContext as Element).visitChildren(visit);
    node?.requestFocus();
  }

  @override
  Widget build(BuildContext context) {
    return Form(
      key: formKey,
      onChanged: onChanged,
      child: AutofillGroup(child: child),
    );
  }
}

/// Lets a screen send one request at a time, however fast the submit button
/// or the keyboard's Done key is pressed.
///
/// ```dart
/// class _MyState extends State<MyScreen> with SubmitGuard {
///   Future<void> _submit() => guardSubmit(() async { ... });
/// }
/// ```
mixin SubmitGuard<T extends StatefulWidget> on State<T> {
  bool _submitting = false;

  /// True while a guarded submit is running.
  bool get isSubmitting => _submitting;

  /// Runs [action] unless one is already running, in which case the call is
  /// ignored. Rebuilds the screen when it starts and ends, so a button can
  /// show [isSubmitting].
  Future<void> guardSubmit(Future<void> Function() action) async {
    if (_submitting) return;
    setState(() => _submitting = true);
    try {
      await action();
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }
}
