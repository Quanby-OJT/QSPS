/// Where the one-time sign-in code is sent when two-step verification asks
/// for one.
enum SignInCodeChannel {
  email,
  sms;

  static SignInCodeChannel fromJson(Object? value) =>
      value == 'sms' ? SignInCodeChannel.sms : SignInCodeChannel.email;

  String toJson() => name;
}

/// The signed-in client's mobile number and SMS settings, as `GET /me/sms`
/// returns them.
class SmsSettings {
  const SmsSettings({
    required this.mobile,
    required this.mobileVerifiedAt,
    required this.smsNotificationsEnabled,
    required this.signInCodeChannel,
    required this.twoFactorEnabled,
  });

  /// The number on the account, as the server stores it. May be a number
  /// saved in the profile that is not verified yet.
  final String? mobile;

  /// Set when a code sent to [mobile] was confirmed. Null: not verified.
  final DateTime? mobileVerifiedAt;
  final bool smsNotificationsEnabled;
  final SignInCodeChannel signInCodeChannel;

  /// Whether two-step verification is on for the account.
  final bool twoFactorEnabled;

  bool get isMobileVerified =>
      mobileVerifiedAt != null && (mobile ?? '').isNotEmpty;

  /// SMS sign-in codes need a verified number and two-step verification on.
  bool get canUseSmsCodes => isMobileVerified && twoFactorEnabled;

  factory SmsSettings.fromJson(Map<String, dynamic> json) {
    final verifiedAt = json['mobileVerifiedAt'];
    return SmsSettings(
      mobile: json['mobile'] as String?,
      mobileVerifiedAt: verifiedAt is String
          ? DateTime.tryParse(verifiedAt)
          : null,
      smsNotificationsEnabled: json['smsNotificationsEnabled'] == true,
      signInCodeChannel: SignInCodeChannel.fromJson(json['mfaOtpChannel']),
      twoFactorEnabled: json['twoFactorEnabled'] == true,
    );
  }
}
