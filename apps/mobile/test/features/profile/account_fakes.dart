import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_riverpod/misc.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/theme/flex_theme_config.dart';
import 'package:mobile/features/auth/data/models/session_model.dart';
import 'package:mobile/features/auth/data/two_factor_repository.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/profile/data/client_profile.dart';
import 'package:mobile/features/profile/data/profile_repository.dart';
import 'package:mobile/features/profile/data/account_repository.dart';
import 'package:mobile/features/profile/data/sms_settings.dart';

/// A refused request, as Dio reports it.
DioException refused(int status, [Object? body]) {
  final request = RequestOptions(path: '/test');
  return DioException(
    requestOptions: request,
    type: DioExceptionType.badResponse,
    response: Response(requestOptions: request, statusCode: status, data: body),
  );
}

/// A request that never reached the server.
DioException offline() => DioException(
  requestOptions: RequestOptions(path: '/test'),
  type: DioExceptionType.connectionError,
);

SmsSettings fakeSettings({
  String? mobile = '+639171234567',
  bool verified = true,
  bool notifications = false,
  SignInCodeChannel channel = SignInCodeChannel.email,
  bool twoFactor = false,
}) => SmsSettings(
  mobile: mobile,
  mobileVerifiedAt: verified ? DateTime.utc(2026, 12, 1) : null,
  smsNotificationsEnabled: notifications,
  signInCodeChannel: channel,
  twoFactorEnabled: twoFactor,
);

const setupKey = 'JBSWY3DPEHPK3PXP';
const totpUri =
    'otpauth://totp/QSPS:juan%40example.test?secret=$setupKey&issuer=QSPS';
const recoveryCodes = ['abcde-fghij', 'klmno-pqrst', 'uvwxy-z0123'];

class FakeTwoFactorRepository implements TwoFactorRepository {
  final calls = <String>[];
  Object? startError;
  Object? confirmError;
  Object? disableError;
  Object? regenerateError;
  Object? sendError;

  /// Called after a successful [disable] or [confirmAuthenticator], so a
  /// test can move the fake account along.
  void Function()? onChanged;

  @override
  Future<AuthenticatorEnrolment> startAuthenticator(String password) async {
    calls.add('start:$password');
    if (startError != null) throw startError!;
    return const AuthenticatorEnrolment(
      totpUri: totpUri,
      recoveryCodes: recoveryCodes,
    );
  }

  @override
  Future<void> confirmAuthenticator(String code) async {
    calls.add('confirm:$code');
    if (confirmError != null) throw confirmError!;
    onChanged?.call();
  }

  @override
  Future<void> disable(String password) async {
    calls.add('disable:$password');
    if (disableError != null) throw disableError!;
    onChanged?.call();
  }

  @override
  Future<List<String>> regenerateRecoveryCodes(String password) async {
    calls.add('regenerate:$password');
    if (regenerateError != null) throw regenerateError!;
    return const ['new01-codes', 'new02-codes'];
  }

  @override
  Future<void> sendEmailCode() async {
    calls.add('send');
    if (sendError != null) throw sendError!;
  }

  @override
  Future<SessionModel> verify({
    required String code,
    required TwoFactorMethod method,
  }) => throw UnimplementedError();
}

class FakeAccountRepository implements AccountRepository {
  FakeAccountRepository(this.settings);

  SmsSettings settings;
  final calls = <String>[];
  Object? loadError;
  Object? changePasswordError;
  Object? requestCodeError;
  Object? verifyCodeError;
  Object? preferencesError;

  @override
  Future<SmsSettings> smsSettings() async {
    calls.add('load');
    if (loadError != null) throw loadError!;
    return settings;
  }

  @override
  Future<void> changePassword({
    required String currentPassword,
    required String newPassword,
  }) async {
    calls.add('password:$currentPassword>$newPassword');
    if (changePasswordError != null) throw changePasswordError!;
  }

  @override
  Future<void> requestSmsCode(String mobile) async {
    calls.add('request:$mobile');
    if (requestCodeError != null) throw requestCodeError!;
  }

  @override
  Future<SmsSettings> verifySmsCode(String code) async {
    calls.add('verify:$code');
    if (verifyCodeError != null) throw verifyCodeError!;
    settings = fakeSettings(
      mobile: settings.mobile,
      verified: true,
      channel: settings.signInCodeChannel,
      twoFactor: settings.twoFactorEnabled,
    );
    return settings;
  }

  @override
  Future<SmsSettings> updateSmsPreferences({
    required bool smsNotificationsEnabled,
    required SignInCodeChannel signInCodeChannel,
    String? password,
  }) async {
    calls.add(
      'prefs:$smsNotificationsEnabled:${signInCodeChannel.name}:'
      '${password ?? '-'}',
    );
    if (preferencesError != null) throw preferencesError!;
    settings = SmsSettings(
      mobile: settings.mobile,
      mobileVerifiedAt: settings.mobileVerifiedAt,
      smsNotificationsEnabled: smsNotificationsEnabled,
      signInCodeChannel: signInCodeChannel,
      twoFactorEnabled: settings.twoFactorEnabled,
    );
    return settings;
  }
}

/// Puts [screen] on a router under a launcher page, so `context.pop` works
/// and the popped result is recorded in [results].
Future<void> pumpRouted(
  WidgetTester tester,
  Widget screen, {
  List<Override> overrides = const [],
  List<Object?>? results,
  ThemeData? theme,
  Size size = const Size(400, 800),
}) async {
  tester.view.physicalSize = size * 2;
  tester.view.devicePixelRatio = 2;
  addTearDown(tester.view.reset);

  final router = GoRouter(
    initialLocation: '/',
    routes: [
      GoRoute(
        path: '/',
        builder: (context, state) => const Scaffold(body: Text('Launcher')),
      ),
      GoRoute(path: '/screen', builder: (context, state) => screen),
      // Targets the screens may push to; each shows its own path.
      GoRoute(
        path: '/account/:page',
        builder: (context, state) =>
            Scaffold(body: Text('Pushed ${state.uri.path}')),
      ),
      GoRoute(
        path: '/account/:page/:step',
        builder: (context, state) =>
            Scaffold(body: Text('Pushed ${state.uri.path}')),
      ),
    ],
  );
  addTearDown(router.dispose);

  await tester.pumpWidget(
    ProviderScope(
      overrides: overrides,
      child: MaterialApp.router(
        theme: theme ?? FlexThemeConfig.light(),
        routerConfig: router,
      ),
    ),
  );
  // Start from the launcher so the screen can pop back to it.
  final pushed = router.push<Object?>('/screen');
  if (results != null) pushed.then(results.add);
  await tester.pump();
  await tester.pump(const Duration(milliseconds: 500));
}

ClientProfile fakeProfile({
  String name = 'Juan Dela Cruz',
  String? email = 'juan@example.test',
  String? mobile = '09171234567',
  String? birthDate = '1990-05-20',
  String? nationality = 'Filipino',
  String? gender = 'Male',
  bool isComplete = true,
}) => ClientProfile(
  name: name,
  email: email,
  mobile: mobile,
  birthDate: birthDate,
  nationality: nationality,
  gender: gender,
  isComplete: isComplete,
  privacyConsentRequired: false,
);

class FakeProfileRepository implements ProfileRepository {
  FakeProfileRepository(this.profile);

  ClientProfile profile;
  Object? loadError;
  Object? saveError;
  final saved = <Map<String, String>>[];

  @override
  Future<ClientProfile> getProfile() async {
    if (loadError != null) throw loadError!;
    return profile;
  }

  @override
  Future<ClientProfile> updateProfile({
    required String name,
    required String mobile,
    required String birthDate,
    required String nationality,
    required String gender,
  }) async {
    saved.add({
      'name': name,
      'mobile': mobile,
      'birthDate': birthDate,
      'nationality': nationality,
      'gender': gender,
    });
    if (saveError != null) throw saveError!;
    profile = fakeProfile(
      name: name,
      email: profile.email,
      mobile: mobile,
      birthDate: birthDate,
      nationality: nationality,
      gender: gender,
    );
    return profile;
  }

  @override
  Future<ClientProfile> acceptPrivacyNotice(String version) async => profile;
}

/// Nobody signed in: the app-wide profile starts empty, which is all the
/// Account screens need from the session.
class SignedOutAuth extends AuthState {
  @override
  Future<SessionModel?> build() async => null;
}
