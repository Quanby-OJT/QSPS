import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:mobile/features/bookings/data/booking_failures.dart';

/// A PDF starts with "%PDF". Anything else (an HTML error page, say) is not a
/// document, whatever the status code said.
bool looksLikePdf(List<int> bytes) {
  return bytes.length >= 4 &&
      bytes[0] == 0x25 &&
      bytes[1] == 0x50 &&
      bytes[2] == 0x44 &&
      bytes[3] == 0x46;
}

/// Letters, digits, dashes and underscores only, so a document number can never
/// leave the folder it is saved in.
String safeFileName(String name, {String fallback = 'document'}) {
  final cleaned = name.replaceAll(RegExp(r'[^A-Za-z0-9_-]'), '_');
  return cleaned.isEmpty ? fallback : cleaned;
}

/// The refusal inside a response that was asked for as bytes.
///
/// A PDF route answers with a body of bytes even when it refuses, so the
/// refusal's JSON has to be read back out of them.
Object? refusalBody(Object? data) {
  if (data is List<int>) {
    try {
      return jsonDecode(utf8.decode(data));
    } catch (_) {
      return null;
    }
  }
  return data;
}

/// The failure for a PDF request that did not give a PDF back.
///
/// [notFoundMessage] replaces the server's wording for a 404, because for a
/// PDF route 404 also means "not yours" and the screen says it the same way.
BookingFailure pdfFailureFrom(
  DioException error, {
  required BookingFailure Function() noAnswer,
  required String notFoundMessage,
}) {
  final response = error.response;
  if (response == null) return noAnswer();
  final status = response.statusCode;
  if (status == 404) return BookingFailure(notFoundMessage, status: status);
  return bookingFailureFromBody(status, refusalBody(response.data));
}
