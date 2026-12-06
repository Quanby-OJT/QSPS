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

## App shell and navigation

`lib/features/home/presentation/screens/home_screen.dart`

- Bottom bar (Material `NavigationBar`): **Home, Bookings, Scan, Documents,
  Account**. Positions are in `HomeTabs`; the selected tab is
  `navigationControllerProvider`, so any widget can switch tabs
  (`ref.read(navigationControllerProvider.notifier).setTab(HomeTabs.bookings)`).
- Scan is an action, not a tab: it pushes `/scan` over the shell, and back
  returns to the tab the user was on.
- Tabs keep their state and are built the first time they are opened.
- Android back on any tab other than Home returns to Home; on Home it leaves
  the app. Screens pushed above the shell use go_router's normal back and the
  iOS edge swipe.
- The Bookings tab has a "Book" button (extended FAB) for one-tap booking.
- The Account tab lists WT-E's Account screens (`AccountActions`: Edit
  profile, Change password, Mobile number and SMS, Two-step verification),
  which live in `lib/features/profile/account_routes.dart`. The old
  `/profile` page is gone (it repeated the tab's header).
- Home shows, in order: the booking awaiting payment (if any), the next
  visit with its QR code, quick actions, and the current announcement.
- "Reset onboarding" is shown only when `!kReleaseMode`
  (`showResetOnboarding`). The template feature tour is gone (no `TourItem`,
  no `showcaseview`).

## Demo mode banner

`lib/core/widgets/demo_mode_banner.dart`, data in
`lib/features/home/data/demo_mode.dart`.

- Reads the public `GET /api/v1/mobile/demo-mode` (`{demoMode,
  demoBannerText}`). Both fields are optional: a missing endpoint, an error
  or `demoMode != true` hides the banner.
- `DemoModeFrame` is the `MaterialApp.router` `builder`, so the banner sits
  above every screen (sign-in included) and takes the status-bar inset.
- Text: the server's `demoBannerText`, else
  "DEMO MODE: simulated payments and messages". Colours:
  `AppColors.warningContainer` / `onWarningContainer`.
- `DemoSmsHint` ("Demo: codes appear in the demo SMS inbox.") goes next to a
  texted code (mobile-number OTP, two-factor one-time code); it shows only
  while demo mode is on.

## Offline banner and read-only offline mode

Full write-up: [OFFLINE.md](OFFLINE.md).

- `OfflineFrame` (`lib/core/widgets/offline_banner.dart`) sits inside
  `DemoModeFrame`, so the two banners stack: demo on top, offline below.
  Colours: `AppColors.neutralContainer` / `onNeutralContainer`. Live region,
  read out once.
- An action that needs the server is disabled offline (`onPressed: offline ?
  null : ...` with `ref.watch(isOfflineProvider)`) and gets
  `const OfflineActionNote()` under it. A launcher (`openBooking`,
  `openPayment`, `openReschedule`) calls `ensureOnline(context)`, which shows
  a warning toast instead of opening the flow. `WizardActions(needsConnection:
  true)` does both for a confirm button.

## Page transitions

`lib/core/navigation/app_page.dart`

```dart
GoRoute(
  path: AppRoutes.help,
  pageBuilder: (context, state) => appPage(state, const HelpScreen()),
)
```

- Every route uses `appPage(...)` (`AppPage` + `AppPageTransitionsBuilder`);
  a route whose screen is picked in a block uses
  `pageBuilder: appPageBuilder((context, state) { ... })`. A test fails on
  any plain `builder:` in `app_router.dart` or a `*_routes.dart` file.
  Android and others fade and rise slightly (`AppMotion.durationStandard`,
  `enterCurve`); iOS keeps the native slide so the edge swipe goes back.
- Reduced motion (`MediaQuery.disableAnimations`): no animation on Android, a
  plain fade on iOS.
- Pages are named after the route path, like go_router's own pages, so
  analytics and breadcrumbs do not change.
- Motion widgets (`lib/shared/widgets/app_motion.dart`), all still with
  reduced motion:
  - `AppStepSwitcher(step: index, child: ...)`: wizard steps fade and slide
    in from the side the user is going.
  - `SuccessCheck()`: a check that pops in once (booking done, payment
    received).
  - `AppHero(tag: AppHeroTags.bookingQr(ref), child: ...)`: shared elements
    (booking QR Home <-> details, document number list -> document).
- Press feedback: `AppCard(onTap:)` ripples, sinks to 98 % while pressed
  (not with reduced motion), can take keyboard focus and gives a selection
  haptic; `AppButton` gives a light haptic.

## Forms

`lib/shared/widgets/app_form.dart` and `app_text_field.dart`

```dart
class _State extends ConsumerState<MyScreen> with SubmitGuard {
  final _formKey = GlobalKey<FormState>();

  Future<void> _submit() => guardSubmit(() async {
    if (!AppForm.validateAndReveal(_formKey)) return;
    await save();
    AppForm.finishAutofill(); // after a successful sign-in / sign-up
  });

  @override
  Widget build(BuildContext context) => AppForm(
    formKey: _formKey,
    child: Column(children: [
      AppTextField(
        labelText: 'Password',
        isPassword: true,                 // Show / Hide password button
        helperText: AuthValidation.passwordRules,
        autofillHints: const [AutofillHints.newPassword],
        textInputAction: TextInputAction.done,
        validator: AuthValidation.password,
        onFieldSubmitted: (_) => _submit(),
      ),
      AppButton(onPressed: isSubmitting ? null : _submit, isLoading: isSubmitting, child: const Text('Save')),
    ]),
  );
}
```

- `AppForm` = `Form` + `AutofillGroup`.
- `AppForm.validateAndReveal` checks every field, scrolls the top-most wrong
  field into view and puts the cursor in it.
- `SubmitGuard.guardSubmit` runs one submit at a time (button and keyboard
  Done together send one request); `isSubmitting` drives the button.
- `AppTextField`: error under the field in `labelMedium` error colour,
  announced (live region); re-checks as the user types once the form has
  been checked; `helperText` for rules; tapping outside closes the keyboard;
  `scrollPadding` keeps room under the focused field for the next field or
  the submit button; `isPassword`, `focusNode`, `onChanged`, `enabled`,
  `textCapitalization`.
- Shared rules: `AuthValidation.email`, `.password`, `.confirmPassword`,
  `.name` (`lib/features/auth/presentation/utils/auth_validation.dart`).
- Scrolling forms use
  `keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag`.
- Forms that check answers themselves (the booking questions) call
  `revealFirstQuestionError(context)`, built on `AppForm.reveal`. Their
  inputs use `questionInputDecoration` (red border only) and the message is
  drawn once, as a live region, by `QuestionScaffold`.

## Layout and orientation

`lib/shared/layout/app_layout.dart`

| API | Use |
| --- | --- |
| `AppBreakpoints.of(context)` / `.forWidth(w)` | `compact` < 600, `medium` < 840, `expanded` |
| `AppBreakpoints.columnsFor(width)` | 2 / 3 / 4 columns for tile grids |
| `MaxWidthBox(child)` | Centres a child at most `AppSizes.maxContentWidth` (560) wide |
| `contentPadding(context)` | List padding: 24 on a phone, wider on a tablet so content stays 560 wide and still scrolls edge to edge |
| `centeredPadding(context)` | Same, with no side padding on a phone, for rows that bring their own margins (settings groups) |
| `MinTapHeight(child)` | At least 48 dp tall, for long-pressable widgets such as `SelectableText` |

- `AppRefreshList` uses `contentPadding` by default.

- Decide layout from the space available (`LayoutBuilder`), never from the
  device type. Cards that put two things side by side stack them when narrow
  or when text is scaled above 130 %.
- Safe areas: app bars and `NavigationBar` handle the status bar, notch and
  gesture bar; the demo banner takes the top inset itself. Do not add a
  second `SafeArea` inside a `Scaffold` that has an app bar.
- **Orientation decision:** phones are portrait only
  (`android:screenOrientation="portrait"`, iPhone
  `UISupportedInterfaceOrientations` = portrait). Tablets may rotate: iPad
  keeps all four orientations (needed for multitasking), and Android 16+
  ignores the portrait request on large screens. Every layout must therefore
  work in tablet landscape, which the layout tests check (1280 x 800).
  Reason: phone landscape gives a 360 dp tall window, too short for the
  booking forms and the scanner, while tablets have room.

## Accessibility checks

- Tests use `meetsGuideline` with `androidTapTargetGuideline`,
  `iOSTapTargetGuideline`, `labeledTapTargetGuideline` and
  `textContrastGuideline`, in light and dark, plus no-overflow runs at
  360 x 640, 800 x 1280, 1280 x 800 and at 200 % text
  (`test/features/home/layout_a11y_test.dart` for the shell and sign-in,
  `test/a11y/phase2_screens_test.dart` for booking, payment, history,
  verification, expedite and account screens). Add new key screens there.
- A tappable card that holds several texts can pass `semanticLabel` to be
  read as one short button label.
- Headings on a page use `Semantics(header: true)`.

## Strings and formats (localization readiness)

- English only for now (no `fil` ARB). Strings live in
  `lib/l10n/app_en.arb`; `flutter gen-l10n` (also run by `flutter pub get`,
  see `l10n.yaml`) writes `lib/l10n/gen/`. The app registers
  `AppLocalizations.localizationsDelegates`.
- A plain string: `const AppText(AppString.key)` (`AppString` in
  `lib/l10n/app_string.dart`; add the key there and to the ARB). A string
  with values: `Text(context.l10n.key(value))` with ARB placeholders.
  `context.l10n` falls back to English when no delegate is above (bare
  `MaterialApp` in tests).
- `test/l10n/no_hard_coded_strings_test.dart` fails on a string literal
  passed to `Text(` in `lib/features` (small allow-list for value-only text).
- Dates and amounts: `formatPesos` (`₱1,234.00`) and `manila_time.dart`
  (Manila clock, "Wednesday, December 2, 2026", "8:00 AM") only;
  `test/l10n/ph_formats_test.dart` checks them against `intl` and fails on
  ad-hoc `DateFormat`, `NumberFormat`, `toStringAsFixed`, `toLocal()` or a
  `'₱` literal in `lib/features`.
