import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/features/bookings/data/booking_failures.dart';
import 'package:mobile/features/payments/data/payment_failures.dart';
import 'package:mobile/features/payments/data/payment_models.dart';

/// The payment endpoints: the channels a booking can be paid with, starting a
/// payment, asking how it is going, and the e-Receipt.
///
/// The app is provider-agnostic: it never talks to a payment gateway. It asks
/// the QSPS server to start a payment, opens the checkout address the server
/// returns, and asks the server what happened. Every method throws a
/// [BookingFailure] (never a raw Dio error), whose message is the server's own
/// wording.
class PaymentsRepository {
  PaymentsRepository(this._dio);

  final Dio _dio;

  /// The channels this booking can be paid with, each with its convenience fee
  /// and the total for this booking.
  Future<CheckoutChannels> checkoutChannels(int bookingId) async {
    final body = await _get(ApiConstants.checkoutChannels(bookingId));
    return _read(() => CheckoutChannels.fromJson(_asMap(body)));
  }

  /// Starts paying [bookingId] with [channelCode] and returns the provider's
  /// checkout address.
  ///
  /// [idempotencyKey] makes a retry safe: sending the same key again returns
  /// the first checkout instead of opening a second payment.
  Future<PaymentCheckout> createPayment({
    required int bookingId,
    required String channelCode,
    required String idempotencyKey,
  }) async {
    try {
      final response = await _dio.post<Object?>(
        ApiConstants.payments,
        data: {'bookingId': bookingId, 'channelCode': channelCode},
        options: Options(headers: {'Idempotency-Key': idempotencyKey}),
      );
      final checkout = _read(
        () => PaymentCheckout.fromJson(_asMap(response.data)),
      );
      return checkout;
    } on DioException catch (error) {
      throw paymentFailureFrom(error);
    }
  }

  /// How the payment is going, according to the server. Read-only.
  Future<PaymentStatus> paymentStatus(int paymentId) async {
    final body = await _get(ApiConstants.paymentStatus(paymentId));
    return _read(() => PaymentStatus.fromJson(_asMap(body)));
  }

  /// The e-Receipt PDF of a paid payment. Only its owner can fetch it.
  ///
  /// [receiptNumber] names the file the client saves.
  Future<ReceiptFile> receipt({
    required int paymentId,
    required String receiptNumber,
  }) async {
    try {
      final response = await _dio.get<List<int>>(
        ApiConstants.paymentReceipt(paymentId),
        options: Options(
          responseType: ResponseType.bytes,
          headers: {'Accept': 'application/pdf'},
        ),
      );
      final data = response.data;
      if (data == null || !_looksLikePdf(data)) {
        throw const BookingFailure(kUnexpectedAnswerMessage);
      }
      return ReceiptFile(
        fileName: '${_safeFileName(receiptNumber)}.pdf',
        bytes: Uint8List.fromList(data),
      );
    } on DioException catch (error) {
      throw _receiptFailureFrom(error);
    }
  }

  Future<Object?> _get(String url) async {
    try {
      final response = await _dio.get<Object?>(url);
      return response.data;
    } on DioException catch (error) {
      throw paymentFailureFrom(error);
    }
  }

  /// Reads an answer, turning a malformed one into a [BookingFailure].
  T _read<T>(T Function() parse) {
    try {
      return parse();
    } on FormatException {
      throw const BookingFailure(kUnexpectedAnswerMessage);
    } on TypeError {
      throw const BookingFailure(kUnexpectedAnswerMessage);
    }
  }

  Map<String, dynamic> _asMap(Object? body) {
    if (body is Map<String, dynamic>) return body;
    if (body is Map) return Map<String, dynamic>.from(body);
    throw const FormatException('Expected an object');
  }
}

/// A PDF starts with "%PDF". Anything else (an HTML error page, say) is not a
/// receipt, whatever the status code said.
bool _looksLikePdf(List<int> bytes) {
  return bytes.length >= 4 &&
      bytes[0] == 0x25 &&
      bytes[1] == 0x50 &&
      bytes[2] == 0x44 &&
      bytes[3] == 0x46;
}

/// Letters, digits, dashes and underscores only, so a receipt number can never
/// leave the folder it is saved in.
String _safeFileName(String receiptNumber) {
  final cleaned = receiptNumber.replaceAll(RegExp(r'[^A-Za-z0-9_-]'), '_');
  return cleaned.isEmpty ? 'e-receipt' : cleaned;
}

/// The receipt endpoint answers with a body of bytes even when it refuses, so
/// the refusal's JSON has to be read back out of them.
BookingFailure _receiptFailureFrom(DioException error) {
  final response = error.response;
  if (response == null) return const PaymentNetworkFailure();
  final data = response.data;
  Object? body = data;
  if (data is List<int>) {
    try {
      body = _decodeJson(data);
    } catch (_) {
      body = null;
    }
  }
  final status = response.statusCode;
  if (status == 404) {
    return BookingFailure(
      'The e-Receipt is not available yet. Check again in a moment.',
      status: status,
    );
  }
  return bookingFailureFromBody(status, body);
}

Object? _decodeJson(List<int> bytes) => jsonDecode(utf8.decode(bytes));
