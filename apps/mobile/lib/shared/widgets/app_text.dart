import 'package:flutter/widgets.dart';
import 'package:mobile/l10n/app_string.dart';
import 'package:mobile/l10n/gen/app_localizations.dart';

export 'package:mobile/l10n/app_string.dart';

/// The app's strings in the current language (RON-279).
///
/// Falls back to English when no [AppLocalizations] is above [context] (a
/// widget test that pumps a bare `MaterialApp`), so a screen never fails for
/// want of a delegate.
AppLocalizations appStringsOf(BuildContext context) =>
    AppLocalizations.of(context) ?? lookupAppLocalizations(const Locale('en'));

extension AppL10nContext on BuildContext {
  /// Shorthand for [appStringsOf]: `context.l10n.someKey`.
  AppLocalizations get l10n => appStringsOf(this);
}

/// A [Text] whose words come from `lib/l10n/app_en.arb`.
///
/// Takes an [AppString] key so it can stay `const`:
///
/// ```dart
/// const AppText(AppString.bookAnAppointment)
/// ```
///
/// For a string with values in it, use `Text(context.l10n.key(value))`.
class AppText extends StatelessWidget {
  const AppText(
    this.string, {
    super.key,
    this.style,
    this.strutStyle,
    this.textAlign,
    this.textDirection,
    this.softWrap,
    this.overflow,
    this.maxLines,
    this.semanticsLabel,
    this.textWidthBasis,
  });

  final AppString string;
  final TextStyle? style;
  final StrutStyle? strutStyle;
  final TextAlign? textAlign;
  final TextDirection? textDirection;
  final bool? softWrap;
  final TextOverflow? overflow;
  final int? maxLines;
  final String? semanticsLabel;
  final TextWidthBasis? textWidthBasis;

  @override
  Widget build(BuildContext context) {
    return Text(
      string.resolve(appStringsOf(context)),
      style: style,
      strutStyle: strutStyle,
      textAlign: textAlign,
      textDirection: textDirection,
      softWrap: softWrap,
      overflow: overflow,
      maxLines: maxLines,
      semanticsLabel: semanticsLabel,
      textWidthBasis: textWidthBasis,
    );
  }
}
