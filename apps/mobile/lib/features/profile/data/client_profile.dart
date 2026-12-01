/// The signed-in client's profile, as `GET /me/profile` returns it (AUTH-1).
///
/// A plain class on purpose: it is read, shown and sent back, never compared
/// or copied, so it needs no generated code.
class ClientProfile {
  const ClientProfile({
    required this.name,
    this.email,
    this.mobile,
    this.birthDate,
    this.nationality,
    this.gender,
    required this.isComplete,
    required this.privacyConsentRequired,
  });

  final String name;

  /// Null for a mobile-only walk-in account.
  final String? email;
  final String? mobile;

  /// `YYYY-MM-DD`.
  final String? birthDate;
  final String? nationality;
  final String? gender;

  /// False until the client has saved every required field once. The portal
  /// stays closed until then.
  final bool isComplete;

  /// No Privacy Notice consent on record, or an older notice than the current
  /// one (PRC-2b).
  final bool privacyConsentRequired;

  factory ClientProfile.fromJson(Map<String, dynamic> json) {
    return ClientProfile(
      name: json['name'] as String? ?? '',
      email: json['email'] as String?,
      mobile: json['mobile'] as String?,
      birthDate: json['birthDate'] as String?,
      nationality: json['nationality'] as String?,
      gender: json['gender'] as String?,
      isComplete: json['isComplete'] == true,
      privacyConsentRequired: json['privacyConsentRequired'] == true,
    );
  }
}
