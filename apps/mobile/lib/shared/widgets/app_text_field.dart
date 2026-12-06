import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import '../../core/theme/app_styles.dart';

/// The app's one text field.
///
/// Form behaviour lives here so every form gets it:
/// - the error shows under the field in readable text and is announced to
///   screen readers;
/// - after the first failed check the field re-checks as the user types, so
///   a fixed error disappears at once;
/// - [isPassword] adds a Show / Hide password button;
/// - tapping outside the field closes the keyboard;
/// - when focused, the field scrolls far enough above the keyboard to keep
///   the next field or the submit button in view too ([scrollPadding]).
///
/// Put fields in an `AppForm` (see `app_form.dart`) for autofill, scrolling
/// to the first error and one-submit-at-a-time.
class AppTextField extends StatefulWidget {
  final TextEditingController? controller;
  final String labelText;
  final Widget? prefixIcon;
  final Widget? suffixIcon;
  final bool obscureText;
  final TextInputType? keyboardType;
  final TextInputAction? textInputAction;
  final Iterable<String>? autofillHints;
  final String? Function(String?)? validator;
  final void Function(String)? onFieldSubmitted;
  final void Function(String)? onChanged;
  final bool autofocus;
  final String? hintText;

  /// A permanent line of help under the field, such as the password rules.
  /// Hidden while an error shows.
  final String? helperText;
  final List<TextInputFormatter>? inputFormatters;

  /// Hides the text and adds a Show / Hide password button. Overrides
  /// [obscureText] and [suffixIcon].
  final bool isPassword;
  final bool enabled;
  final TextCapitalization textCapitalization;

  /// A focus node owned by the caller, for moving focus between fields.
  final FocusNode? focusNode;

  /// Space kept clear around the field when it scrolls into view. The
  /// default leaves room under it for the next field or the submit button.
  final EdgeInsets scrollPadding;

  /// The default [scrollPadding].
  static const EdgeInsets defaultScrollPadding = EdgeInsets.fromLTRB(
    AppSpacing.s20,
    AppSpacing.s20,
    AppSpacing.s20,
    AppSpacing.s48 * 3,
  );

  const AppTextField({
    super.key,
    this.controller,
    required this.labelText,
    this.prefixIcon,
    this.suffixIcon,
    this.obscureText = false,
    this.keyboardType,
    this.textInputAction,
    this.autofillHints,
    this.validator,
    this.onFieldSubmitted,
    this.onChanged,
    this.autofocus = false,
    this.hintText,
    this.helperText,
    this.inputFormatters,
    this.isPassword = false,
    this.enabled = true,
    this.textCapitalization = TextCapitalization.none,
    this.focusNode,
    this.scrollPadding = defaultScrollPadding,
  });

  @override
  State<AppTextField> createState() => _AppTextFieldState();
}

class _AppTextFieldState extends State<AppTextField> {
  FocusNode? _ownFocusNode;
  bool _isFocused = false;
  String? _errorText;

  /// Set once the form has checked this field: from then on it re-checks on
  /// every change.
  bool _checked = false;
  bool _passwordHidden = true;

  FocusNode get _focusNode =>
      widget.focusNode ?? (_ownFocusNode ??= FocusNode());

  @override
  void initState() {
    super.initState();
    _focusNode.addListener(_onFocusChange);
  }

  @override
  void didUpdateWidget(covariant AppTextField oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.focusNode != widget.focusNode) {
      (oldWidget.focusNode ?? _ownFocusNode)?.removeListener(_onFocusChange);
      _focusNode.addListener(_onFocusChange);
    }
  }

  void _onFocusChange() {
    if (!mounted) return;
    setState(() => _isFocused = _focusNode.hasFocus);
  }

  @override
  void dispose() {
    _focusNode.removeListener(_onFocusChange);
    _ownFocusNode?.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);

    Color dividerColor = theme.colorScheme.outlineVariant;
    double dividerHeight = 0.5;

    if (_errorText != null) {
      dividerColor = theme.colorScheme.error;
      dividerHeight = 2.0;
    } else if (_isFocused) {
      dividerColor = theme.colorScheme.primary;
      dividerHeight = 2.0;
    }

    final obscure = widget.isPassword ? _passwordHidden : widget.obscureText;
    final suffix = widget.isPassword
        ? IconButton(
            tooltip: _passwordHidden ? 'Show password' : 'Hide password',
            constraints: const BoxConstraints(
              minWidth: AppSizes.minTapTarget,
              minHeight: AppSizes.minTapTarget,
            ),
            icon: Icon(
              _passwordHidden
                  ? Icons.visibility_outlined
                  : Icons.visibility_off_outlined,
            ),
            onPressed: () => setState(() => _passwordHidden = !_passwordHidden),
          )
        : widget.suffixIcon;

    final below = _errorText ?? widget.helperText;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: [
        TextFormField(
          controller: widget.controller,
          focusNode: _focusNode,
          autofocus: widget.autofocus,
          enabled: widget.enabled,
          obscureText: obscure,
          enableSuggestions: !obscure,
          autocorrect: !obscure,
          keyboardType: widget.isPassword
              ? TextInputType.visiblePassword
              : widget.keyboardType,
          textInputAction: widget.textInputAction,
          textCapitalization: widget.textCapitalization,
          autofillHints: widget.enabled ? widget.autofillHints : null,
          inputFormatters: widget.inputFormatters,
          scrollPadding: widget.scrollPadding,
          autovalidateMode: _checked
              ? AutovalidateMode.onUserInteraction
              : AutovalidateMode.disabled,
          onTapOutside: (_) => _focusNode.unfocus(),
          onChanged: widget.onChanged,
          style: theme.textTheme.bodyLarge?.copyWith(
            color: theme.colorScheme.onSurface.withValues(alpha: 0.9),
          ),
          decoration: InputDecoration(
            labelText: widget.labelText,
            hintText: widget.hintText,
            prefixIcon: widget.prefixIcon != null
                ? IconTheme(
                    data: IconThemeData(
                      color: _isFocused
                          ? theme.colorScheme.primary
                          : theme.colorScheme.onSurfaceVariant,
                    ),
                    child: widget.prefixIcon!,
                  )
                : null,
            suffixIcon: suffix,
            border: InputBorder.none,
            enabledBorder: InputBorder.none,
            focusedBorder: InputBorder.none,
            errorBorder: InputBorder.none,
            focusedErrorBorder: InputBorder.none,
            disabledBorder: InputBorder.none,
            contentPadding: const EdgeInsets.symmetric(vertical: 12),
            floatingLabelStyle: theme.textTheme.labelMedium?.copyWith(
              color: _errorText != null
                  ? theme.colorScheme.error
                  : theme.colorScheme.primary,
            ),
            labelStyle: theme.textTheme.bodyLarge?.copyWith(
              color: theme.colorScheme.onSurfaceVariant,
            ),
            errorStyle: AppTypography.hiddenErrorStyle,
          ),
          validator: (value) {
            String? error;
            if (widget.validator != null) {
              error = widget.validator!(value);
            }
            WidgetsBinding.instance.addPostFrameCallback((_) {
              if (!mounted) return;
              if (_errorText != error || !_checked) {
                setState(() {
                  _errorText = error;
                  _checked = true;
                });
              }
            });
            return error;
          },
          onFieldSubmitted: widget.onFieldSubmitted,
        ),
        AnimatedContainer(
          duration: AppMotion.durationFast,
          curve: AppMotion.enterCurve,
          height: dividerHeight,
          width: double.infinity,
          decoration: BoxDecoration(
            color: dividerColor,
            borderRadius: BorderRadius.circular(dividerHeight / 2),
          ),
        ),
        AnimatedSize(
          duration: AppMotion.durationFast,
          curve: AppMotion.enterCurve,
          alignment: Alignment.topCenter,
          child: below != null
              ? Padding(
                  padding: const EdgeInsets.only(top: AppSpacing.s8),
                  child: Semantics(
                    liveRegion: _errorText != null,
                    child: Text(
                      below,
                      key: _errorText != null
                          ? const ValueKey('app-text-field-error')
                          : const ValueKey('app-text-field-helper'),
                      style: theme.textTheme.labelMedium?.copyWith(
                        color: _errorText != null
                            ? theme.colorScheme.error
                            : theme.colorScheme.onSurfaceVariant,
                      ),
                    ),
                  ),
                )
              : const SizedBox(width: double.infinity, height: 0),
        ),
      ],
    );
  }
}
