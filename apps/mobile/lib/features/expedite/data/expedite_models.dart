import 'package:mobile/features/bookings/data/booking_models.dart';

String _text(Object? value, String name) {
  if (value is String) return value;
  throw FormatException('Expected text for "$name"');
}

String? _optionalText(Object? value) =>
    value is String && value.isNotEmpty ? value : null;

int _wholeNumber(Object? value, String name) {
  if (value is int) return value;
  if (value is num && value == value.roundToDouble()) return value.toInt();
  throw FormatException('Expected a whole number for "$name"');
}

DateTime _instant(Object? value, String name) {
  if (value is String) {
    final parsed = DateTime.tryParse(value);
    if (parsed != null) return parsed.toUtc();
  }
  throw FormatException('Expected a date for "$name"');
}

DateTime? _optionalInstant(Object? value, String name) =>
    value == null ? null : _instant(value, name);

/// Where a request stands, in the three words the client needs.
enum ExpeditePhase {
  /// Waiting for BOQ staff to decide.
  pending,

  /// Approved: the request is now a booking in a slot.
  approved,

  /// Turned down, with a reason.
  rejected,

  /// Approved, then cancelled (for example, not paid in time).
  closed,
}

/// The slot BOQ staff placed an approved request in.
class ExpediteSlot {
  const ExpediteSlot({
    required this.scheduleSlotId,
    required this.startsAt,
    required this.endsAt,
  });

  factory ExpediteSlot.fromJson(Map<String, dynamic> json) => ExpediteSlot(
    scheduleSlotId: _wholeNumber(json['scheduleSlotId'], 'scheduleSlotId'),
    startsAt: _instant(json['startsAt'], 'startsAt'),
    endsAt: _instant(json['endsAt'], 'endsAt'),
  );

  final int scheduleSlotId;
  final DateTime startsAt;
  final DateTime endsAt;
}

/// One of the client's expedite requests, as the server sends it.
class ExpediteRequest {
  const ExpediteRequest({
    required this.bookingId,
    required this.referenceNumber,
    required this.status,
    required this.serviceName,
    required this.locationName,
    required this.requestedDate,
    required this.reason,
    required this.travelDocumentName,
    required this.feeCentavos,
    required this.createdAt,
    required this.decidedAt,
    required this.rejectionReason,
    required this.assignedSlot,
    required this.holdExpiresAt,
  });

  factory ExpediteRequest.fromJson(Map<String, dynamic> json) {
    final slot = json['assignedSlot'];
    return ExpediteRequest(
      bookingId: _wholeNumber(json['bookingId'], 'bookingId'),
      referenceNumber: _text(json['referenceNumber'], 'referenceNumber'),
      status: _text(json['status'], 'status'),
      serviceName: _text(json['serviceName'], 'serviceName'),
      locationName: _text(json['locationName'], 'locationName'),
      requestedDate: _text(json['requestedDate'], 'requestedDate'),
      reason: _text(json['reason'], 'reason'),
      travelDocumentName: _optionalText(json['travelDocumentName']),
      feeCentavos: _wholeNumber(json['feeCentavos'], 'feeCentavos'),
      createdAt: _instant(json['createdAt'], 'createdAt'),
      decidedAt: _optionalInstant(json['decidedAt'], 'decidedAt'),
      rejectionReason: _optionalText(json['rejectionReason']),
      assignedSlot: slot == null
          ? null
          : ExpediteSlot.fromJson(asJsonMap(slot)),
      holdExpiresAt: _optionalInstant(json['holdExpiresAt'], 'holdExpiresAt'),
    );
  }

  /// The booking this request is. Once approved it is an ordinary booking.
  final int bookingId;
  final String referenceNumber;

  /// The booking's exact status: `pending_approval`, `rejected`, or a status
  /// of an approved booking (`pending_payment`, `paid`, ...).
  final String status;
  final String serviceName;
  final String locationName;

  /// The Manila date asked for, YYYY-MM-DD.
  final String requestedDate;
  final String reason;

  /// The travel document's file name, when one was attached.
  final String? travelDocumentName;
  final int feeCentavos;
  final DateTime createdAt;
  final DateTime? decidedAt;
  final String? rejectionReason;
  final ExpediteSlot? assignedSlot;

  /// When an approved, unpaid request stops holding its place.
  final DateTime? holdExpiresAt;

  ExpeditePhase get phase => switch (status) {
    'pending_approval' => ExpeditePhase.pending,
    'rejected' => ExpeditePhase.rejected,
    'cancelled' || 'forfeited' => ExpeditePhase.closed,
    _ => ExpeditePhase.approved,
  };

  /// Approved and still waiting for payment.
  bool get awaitsPayment => status == 'pending_payment';
}

/// The optional travel document, once uploaded.
class TravelDocument {
  const TravelDocument({required this.fileKey, required this.fileName});

  final String fileKey;
  final String fileName;

  Map<String, Object?> toJson() => {'fileKey': fileKey, 'fileName': fileName};
}

/// What a new request sends.
class ExpediteDraft {
  const ExpediteDraft({
    required this.serviceId,
    required this.locationId,
    required this.requestedDate,
    required this.reason,
    this.travelDocument,
    this.formTemplateId,
    this.answers,
    this.acceptedPolicyDocumentIds = const [],
  });

  final int serviceId;
  final int locationId;

  /// The Manila date wanted, YYYY-MM-DD.
  final String requestedDate;
  final String reason;
  final TravelDocument? travelDocument;

  /// Set, with [answers], when the Service has a questionnaire.
  final int? formTemplateId;
  final Map<String, Object?>? answers;
  final List<int> acceptedPolicyDocumentIds;

  Map<String, Object?> toJson() {
    final template = formTemplateId;
    return {
      'serviceId': serviceId,
      'locationId': locationId,
      'requestedDate': requestedDate,
      'reason': reason.trim(),
      'travelDocument': travelDocument?.toJson(),
      if (template != null)
        'form': {'formTemplateId': template, 'answers': answers ?? const {}},
      'acceptedPolicyDocumentIds': acceptedPolicyDocumentIds,
    };
  }
}

/// Shortest and longest reason the server accepts.
const int kMinExpediteReasonLength = 10;
const int kMaxExpediteReasonLength = 1000;

/// The message shown under the reason, or null when it is fine. The same
/// limits and words as the server.
String? checkExpediteReason(String? value) {
  final text = value?.trim() ?? '';
  if (text.length < kMinExpediteReasonLength) {
    return 'Explain why you need this date in at least '
        '$kMinExpediteReasonLength characters';
  }
  if (text.length > kMaxExpediteReasonLength) {
    return 'Keep the reason under $kMaxExpediteReasonLength characters';
  }
  return null;
}
