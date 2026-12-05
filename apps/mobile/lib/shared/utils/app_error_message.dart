import 'dart:async';

import 'package:dio/dio.dart';
import 'package:mobile/features/account_deletion/data/account_deletion_repository.dart';
import 'package:mobile/features/bookings/data/booking_failures.dart';

/// Central error → message mapping (RON-269 AC3).
///
/// Every screen that has to put an error in front of the user goes through
/// [appErrorMessage] (directly, or through `AppToast.errorFrom`). It returns a
/// fixed, friendly sentence. Nothing derived from an exception's `toString()`
/// or Dio's `message` is ever shown, so a URL, host, port, stack frame or raw
/// server text cannot reach the screen.
///
/// Feature failures that already carry a vetted, user-facing message
/// ([BookingFailure] and its subclasses, [AccountDeletionFailure]) keep it.
String appErrorMessage(Object? error) {
  if (error is BookingFailure) return error.message;
  if (error is AccountDeletionFailure) return error.message;
  if (error is DioException) return networkErrorMessage(error);
  if (error is TimeoutException) return AppErrorText.timeout;
  return AppErrorText.generic;
}

/// The friendly sentence for a failed request, from the kind of failure and
/// the HTTP status only.
String networkErrorMessage(DioException error) {
  switch (error.type) {
    case DioExceptionType.connectionTimeout:
    case DioExceptionType.sendTimeout:
    case DioExceptionType.receiveTimeout:
      return AppErrorText.timeout;
    case DioExceptionType.connectionError:
      return AppErrorText.offline;
    case DioExceptionType.badCertificate:
      return AppErrorText.insecure;
    case DioExceptionType.cancel:
      return AppErrorText.cancelled;
    case DioExceptionType.badResponse:
    case DioExceptionType.unknown:
      return statusErrorMessage(error.response?.statusCode);
  }
}

/// Coarse text by HTTP status: "sign in again", "not allowed", "slow down",
/// "not your fault".
String statusErrorMessage(int? status) {
  if (status == null) return AppErrorText.offline;
  if (status == 401) return AppErrorText.signedOut;
  if (status == 403) return AppErrorText.forbidden;
  if (status == 404) return AppErrorText.notFound;
  if (status == 400 || status == 422) return AppErrorText.badInput;
  if (status == 429) return AppErrorText.rateLimited;
  if (status >= 500) return AppErrorText.server;
  return AppErrorText.generic;
}

/// The fixed sentences, so tests and screens can refer to them.
class AppErrorText {
  AppErrorText._();

  static const generic = 'Something went wrong. Please try again.';
  static const timeout =
      'The server took too long to respond. Please try again.';
  static const offline =
      'Could not reach the server. Check your connection and try again.';
  static const insecure = 'Could not establish a secure connection.';
  static const cancelled = 'The request was cancelled.';
  static const signedOut = 'Your session has ended. Please sign in again.';
  static const forbidden = 'You are not allowed to do that.';
  static const notFound = 'We could not find what you were looking for.';
  static const badInput = 'Please check the details you entered.';
  static const rateLimited =
      'Too many attempts. Please wait a moment and try again.';
  static const server =
      'The server is having trouble. Please try again shortly.';
}
