import 'package:mobile/core/constants/api_constants.dart';

/// The client's expedite endpoints. Kept beside the feature so the shared
/// constants file stays small.
class ExpediteEndpoints {
  ExpediteEndpoints._();

  static String get _base => '${ApiConstants.versionedUrl}/expedite';

  /// `GET`: whether expedite requests are open (`{enabled}`).
  static String get settings => '$_base/settings';

  /// `GET ?serviceId=`: the written policies for an expedite request.
  static String get policies => '$_base/policies';

  /// `GET ?serviceId=`: the Service's questionnaire, or null.
  static String get form => '$_base/form';

  /// `POST` multipart `file`: a travel document or a file answer.
  static String get uploads => '$_base/uploads';

  /// `GET`: the caller's requests, newest first. `POST`: a new request.
  static String get requests => '$_base/requests';
}
