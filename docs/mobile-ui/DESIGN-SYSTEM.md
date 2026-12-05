# Mobile design system

How the Flutter app (`apps/mobile`) looks and gives feedback. Every new
screen uses these pieces. Do not build a second version of any of them.

Open the live gallery in a debug build: **Settings > Design system**, or
navigate to `/design-system` (`AppRoutes.designSystem`). The route is only
registered when `kDebugMode` is true, so it never ships in a release build.
The gallery shows every component below in light and dark.

## The rule

In `lib/` outside `lib/core/theme/`:

- no raw `Colors.*` (only `Colors.transparent` is allowed),
- no `Color(0x...)` literals,
- no one-off `fontSize:` values,
- no `showSnackBar(` outside `app_toast.dart`,
- no `AlertDialog(` or `showDialog` outside `app_dialog.dart`,
- no toast or snackbar packages (`toastification`, `awesome_snackbar_content`, etc.).

`test/design_system/no_raw_styles_test.dart` fails the build if any of these
appear. Take colours from `Theme.of(context).colorScheme` or
`AppColors.of(context)`, sizes from `Theme.of(context).textTheme`, and
spacing from `AppSpacing`.

## Tokens

### Colour

`lib/core/theme/app_colors.dart`

- `BoqPalette`: the raw brand constants (blue `#1557B0`, navy `#0A2540`,
  gold `#F5C542`, mist `#F5F7FB`, navy surface `#0F1A2C`, red `#B42318`, and
  so on). Only theme code reads these directly.
- `ColorScheme`: built from the palette by `FlexThemeConfig.light()` /
  `.dark()` (`lib/core/theme/flex_theme_config.dart`). Primary is BOQ blue,
  secondary navy, tertiary gold. The scaffold is mist (light) or navy (dark).
- `AppColors` (a `ThemeExtension`, read with `AppColors.of(context)`):
  - status: `success`, `warning`, `danger`, `info`, each with `on…`,
    `…Container` and `on…Container`, plus `neutralContainer` /
    `onNeutralContainer`;
  - brand: `brandNavy` / `onBrandNavy`, `brandGold` / `onBrandGold`;
  - special surfaces: `scrim`, `qrBackground` / `qrForeground` (always
    black on white so a QR code scans in dark mode), `cameraBackground` /
    `onCamera`, `skeletonBase` / `skeletonHighlight`.
- `StatusTone { good, waiting, bad, info, neutral }` and
  `AppColors.of(context).tone(tone)`, which returns
  `({Color background, Color foreground, Color solid})`.

Every status pair passes WCAG AA (4.5:1) in light and dark, checked by
`test/core/theme/app_colors_contrast_test.dart`.

There is no colour picker. Users choose only System, Light or Dark
(`ThemeController.setThemeMode`).

### Spacing, radii, sizes, motion, type

`lib/core/theme/app_styles.dart`

| Token | Values |
| --- | --- |
| `AppSpacing` | `s2 s4 s8 s12 s16 s20 s24 s32 s48`, `screen` (= 24) |
| `AppRadii` | `small` 8, `medium` 12, `large` 16, `pill` 24, `circle`; `…Radius` `BorderRadius` versions |
| `AppSizes` | `minTapTarget` 48, `buttonHeight` 52, `iconSmall` 18, `iconMedium` 24, `iconLarge` 48, `iconHero` 64, `maxContentWidth` 560 |
| `AppShadows` | `subtle(scheme)`, `thumb(scheme)` |
| `AppMotion` | `durationFast` 200 ms, `durationStandard` 300 ms, `skeletonPulse` 1200 ms, `enterCurve`, `transitionCurve` |
| `AppTypography` | `fontFamily` (`NotoSans`, bundled, OFL), `hiddenErrorStyle` |

Text sizes come only from `Theme.of(context).textTheme` (`titleLarge`,
`bodyMedium`, `labelLarge`, ...). Change weight or colour with `copyWith`,
never size.

## Components

### AppButton

`lib/shared/widgets/app_button.dart`

```dart
AppButton(
  onPressed: submit,          // null disables it
  child: const Text('Pay now'),
  isSecondary: false,         // outlined style
  isDestructive: false,       // error colours, for delete / sign out
  isLoading: false,           // spinner, ignores taps
  icon: Icons.payments_outlined,
)
```

Full width, 52 high, at least a 48 tap target.

### AppCard

`lib/shared/widgets/app_card.dart`

```dart
AppCard(
  padding: const EdgeInsets.all(AppSpacing.s16),
  margin: EdgeInsets.zero,
  onTap: open,                // optional; adds ripple and button semantics
  child: ...,
)
```

### AppTextField

`lib/shared/widgets/app_text_field.dart`

```dart
AppTextField(
  controller: email,
  labelText: 'Email',
  hintText: 'name@example.com',
  prefixIcon: Icons.mail_outline,
  keyboardType: TextInputType.emailAddress,
  textInputAction: TextInputAction.next,
  autofillHints: const [AutofillHints.email],
  validator: validateEmail,
  onFieldSubmitted: (_) => next(),
)
```

Also `obscureText`, `suffixIcon`, `autofocus`, `inputFormatters`. This is
the only text field. Form-level behaviour (validation timing, autofill,
focus order) is added to this widget, not to a new one.

### StatusChip

`lib/shared/widgets/status_chip.dart`

```dart
StatusChip(label: 'Paid', tone: StatusTone.good, icon: Icons.check)
```

Tones: `good` (green), `waiting` (amber), `bad` (red), `info` (blue),
`neutral` (grey). Map a domain status to a tone in the feature, then use
this chip. The chip always shows its label as text, so meaning never
depends on colour alone.

## Feedback

### AppToast

`lib/shared/widgets/app_toast.dart`. The only way to show a toast or
snackbar.

```dart
AppToast.success(context, 'Booking confirmed.');
AppToast.info(context, 'Your receipt was saved.', title: 'Saved');
AppToast.warning(context, 'You are offline.');
AppToast.error(context, 'Payment failed.',
    actionLabel: 'Try again', onAction: retry);
AppToast.errorFrom(context, error);   // text from appErrorMessage(error)
AppToast.hide(context);
```

- `context` may be `null` (for example after a screen has popped): the toast
  then uses `AppToast.messengerKey`, which is set on `MaterialApp.router`.
- A new toast replaces the one on screen; toasts do not queue.
- Durations: success and info 4 s, warning 6 s, error 10 s, or pass
  `duration:` to `AppToast.show`.
- Floats above the bottom navigation and the keyboard, has a Dismiss button,
  and its colours come from `AppColors` for the type.
- Never pass `error.toString()` or a server message. Use `errorFrom`.

### AppDialog

`lib/shared/widgets/app_dialog.dart`. The only dialog style.

```dart
final ok = await AppDialog.confirm(
  context,
  title: 'Sign out?',
  message: 'You will need to sign in again.',
  confirmLabel: 'Sign out',
  cancelLabel: 'Cancel',
  destructive: true,          // red confirm button
  icon: Icons.logout,
);                            // true only if confirmed

await AppDialog.info(
  context,
  title: 'Privacy notice',
  message: '...',             // or content: a widget
  closeLabel: 'Close',
);
```

`AppDialogView` is public for galleries and tests.

## States

`lib/shared/widgets/app_states.dart`

| Widget | Use |
| --- | --- |
| `AppSkeleton({width, height = 14, borderRadius})`, `AppSkeleton.circle(size)` | One grey block. Pulses; stops when the system asks for reduced motion. |
| `SkeletonCard({lines = 3, showChip = true})`, `SkeletonCardFrame(child)` | A card-shaped placeholder for a list row. |
| `SkeletonDocumentPage(semanticLabel)` | A whole document or receipt page loading. |
| `AppSkeletonList({semanticLabel, itemCount = 4, itemBuilder, header, padding, shrinkWrap})` | A loading list. Announced once to screen readers by `semanticLabel`. |
| `EmptyState({icon, title, message, actionLabel, onAction, secondaryActionLabel, onSecondaryAction})` | Nothing to show yet. Always say what to do next. |
| `ErrorState({message, onRetry, title, retryLabel = 'Try again', compact = false})` | Loading failed. `compact: true` for inside a card. |
| `AppRefreshList({onRefresh, children, padding})` | Pull-to-refresh list that also works when short or empty. |

Pattern for an `AsyncValue`:

```dart
return switch (state) {
  AsyncData(:final value) when value.isEmpty => EmptyState(
      icon: Icons.receipt_long_outlined,
      title: 'No bookings yet',
      message: 'Your bookings will appear here.',
      actionLabel: 'Book a service',
      onAction: book,
    ),
  AsyncData(:final value) => AppRefreshList(onRefresh: refresh, children: [...]),
  AsyncError(:final error) => ErrorState(
      message: appErrorMessage(error),
      onRetry: () => ref.invalidate(provider),
    ),
  _ => const AppSkeletonList(semanticLabel: 'Loading bookings'),
};
```

Use skeletons for content-shaped data (lists, cards, documents). A spinner
is fine only for a short action such as a button press.

## Error mapping

`lib/shared/utils/app_error_message.dart`

- `appErrorMessage(Object? error)` returns a fixed, friendly sentence:
  - `BookingFailure` and `AccountDeletionFailure` keep their own vetted
    message;
  - `DioException` goes through `networkErrorMessage`;
  - `TimeoutException` gives the timeout text;
  - anything else gives the generic text.
- `networkErrorMessage(DioException)` uses only the failure type and HTTP
  status, never Dio's message or the URL.
- `statusErrorMessage(int? status)`: 401 signed out, 403 not allowed, 404
  not found, 400/422 check details, 429 slow down, 5xx server trouble.
- `AppErrorText` holds the sentences so tests and screens can compare.

Sign-in has its own rules (one message for every credential failure) in
`lib/features/auth/presentation/utils/auth_error_message.dart`, which reuses
`networkErrorMessage` for connection problems.

New feature failures: add a typed failure with a user-facing `message` and
add it to `appErrorMessage`, rather than formatting errors in a screen.

## Brand surfaces

- Native splash and launcher icons are generated from
  `assets/launcher/` with `dart run flutter_native_splash:create` and
  `dart run flutter_launcher_icons` (config in `pubspec.yaml`). The splash
  colours equal the scaffold colours so there is no flash.
- Auth screens use `AuthStyles` and `AuthHeroIcon`
  (`lib/features/auth/presentation/widgets/auth_layout.dart`).
- `BrandLogo` (`lib/shared/widgets/brand_logo.dart`) for the logo.

## Adding something new

1. Look in the gallery first. If a component is close, extend it.
2. A genuinely new shared widget goes in `lib/shared/widgets/`, uses only
   tokens, and is added to `designSystemSections` in
   `lib/core/debug/design_system_screen.dart` so it shows in both themes.
3. A new colour role goes in `AppColors` (light and dark) with a contrast
   test, never inline.
