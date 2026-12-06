/// What the booking endpoints send, read into plain Dart classes.
///
/// Parsing is strict about the fields the app needs and throws a
/// [FormatException] when one is missing or has the wrong type; the repository
/// turns that into "the server sent an answer the app could not read".
library;

int _wholeNumber(Object? value, String name) {
  if (value is int) return value;
  if (value is num && value == value.roundToDouble()) return value.toInt();
  throw FormatException('Expected a whole number for "$name"');
}

String _text(Object? value, String name) {
  if (value is String) return value;
  throw FormatException('Expected text for "$name"');
}

DateTime _instant(Object? value, String name) {
  if (value is String) {
    final parsed = DateTime.tryParse(value);
    if (parsed != null) return parsed.toUtc();
  }
  throw FormatException('Expected a date and time for "$name"');
}

/// A JSON object, whatever map type the decoder produced.
Map<String, dynamic> asJsonMap(Object? value) {
  if (value is Map<String, dynamic>) return value;
  if (value is Map) return Map<String, dynamic>.from(value);
  throw const FormatException('Expected an object');
}

/// A JSON array.
List<Object?> asJsonList(Object? value) {
  if (value is List) return value.cast<Object?>();
  throw const FormatException('Expected a list');
}

/// RON-291: `clientRescheduleEnabled` on a booking. Optional: an older
/// server, or a missing or unreadable value, means rescheduling is allowed
/// (the policy's default), and the server still has the last word.
bool clientRescheduleEnabledFrom(Map<String, dynamic> json) =>
    json['clientRescheduleEnabled'] != false;

/// A Service the client can book.
class BookableService {
  const BookableService({
    required this.id,
    required this.name,
    required this.categoryName,
    required this.feeCentavos,
  });

  factory BookableService.fromJson(Map<String, dynamic> json) {
    return BookableService(
      id: _wholeNumber(json['id'], 'id'),
      name: _text(json['name'], 'name'),
      categoryName: json['categoryName'] is String
          ? json['categoryName'] as String
          : '',
      feeCentavos: _wholeNumber(json['feeCentavos'], 'feeCentavos'),
    );
  }

  final int id;
  final String name;
  final String categoryName;
  final int feeCentavos;
}

/// A Bureau location that takes bookings.
class BookableLocation {
  const BookableLocation({
    required this.id,
    required this.name,
    required this.address,
  });

  factory BookableLocation.fromJson(Map<String, dynamic> json) {
    return BookableLocation(
      id: _wholeNumber(json['id'], 'id'),
      name: _text(json['name'], 'name'),
      address: json['address'] is String ? json['address'] as String : '',
    );
  }

  final int id;
  final String name;
  final String address;
}

/// One slot with its remaining places. A slot is unavailable when it is full,
/// closed, or already started.
class SlotAvailability {
  const SlotAvailability({
    required this.id,
    required this.startsAt,
    required this.endsAt,
    required this.remainingCapacity,
    required this.isAvailable,
  });

  factory SlotAvailability.fromJson(Map<String, dynamic> json) {
    return SlotAvailability(
      id: _wholeNumber(json['id'], 'id'),
      startsAt: _instant(json['startsAt'], 'startsAt'),
      endsAt: _instant(json['endsAt'], 'endsAt'),
      remainingCapacity: _wholeNumber(
        json['remainingCapacity'],
        'remainingCapacity',
      ),
      isAvailable: json['isAvailable'] == true,
    );
  }

  final int id;
  final DateTime startsAt;
  final DateTime endsAt;
  final int remainingCapacity;
  final bool isAvailable;
}

/// One Service on a Booking, with the slot it is booked for.
class BookingItem {
  const BookingItem({
    required this.id,
    required this.serviceId,
    required this.serviceName,
    required this.locationId,
    required this.locationName,
    required this.scheduleSlotId,
    required this.startsAt,
    required this.endsAt,
    required this.feeCentavos,
    required this.rescheduleCount,
    required this.status,
  });

  factory BookingItem.fromJson(Map<String, dynamic> json) {
    return BookingItem(
      id: _wholeNumber(json['id'], 'id'),
      serviceId: _wholeNumber(json['serviceId'], 'serviceId'),
      serviceName: _text(json['serviceName'], 'serviceName'),
      locationId: _wholeNumber(json['locationId'], 'locationId'),
      locationName: _text(json['locationName'], 'locationName'),
      scheduleSlotId: _wholeNumber(json['scheduleSlotId'], 'scheduleSlotId'),
      startsAt: _instant(json['startsAt'], 'startsAt'),
      endsAt: _instant(json['endsAt'], 'endsAt'),
      feeCentavos: _wholeNumber(json['feeCentavos'], 'feeCentavos'),
      rescheduleCount: json['rescheduleCount'] == null
          ? 0
          : _wholeNumber(json['rescheduleCount'], 'rescheduleCount'),
      status: _text(json['status'], 'status'),
    );
  }

  final int id;
  final int serviceId;
  final String serviceName;
  final int locationId;
  final String locationName;
  final int scheduleSlotId;
  final DateTime startsAt;
  final DateTime endsAt;
  final int feeCentavos;
  final int rescheduleCount;
  final String status;

  /// Only an item still `booked` can be moved to another slot.
  bool get isBooked => status == 'booked';
}

/// A Booking: one Reference Number, one payment, one or more items.
class Booking {
  const Booking({
    required this.id,
    required this.referenceNumber,
    required this.status,
    required this.totalCentavos,
    required this.holdExpiresAt,
    required this.payOnsite,
    required this.items,
    this.rescheduleLimit,
    this.clientRescheduleEnabled = true,
  });

  factory Booking.fromJson(Map<String, dynamic> json) {
    return Booking(
      id: _wholeNumber(json['id'], 'id'),
      referenceNumber: _text(json['referenceNumber'], 'referenceNumber'),
      status: _text(json['status'], 'status'),
      totalCentavos: _wholeNumber(json['totalCentavos'], 'totalCentavos'),
      holdExpiresAt: json['holdExpiresAt'] == null
          ? null
          : _instant(json['holdExpiresAt'], 'holdExpiresAt'),
      payOnsite: json['payOnsite'] == true,
      rescheduleLimit: json['rescheduleLimit'] == null
          ? null
          : _wholeNumber(json['rescheduleLimit'], 'rescheduleLimit'),
      clientRescheduleEnabled: clientRescheduleEnabledFrom(json),
      items: [
        for (final item in asJsonList(json['items']))
          BookingItem.fromJson(asJsonMap(item)),
      ],
    );
  }

  final int id;
  final String referenceNumber;
  final String status;
  final int totalCentavos;

  /// When an unpaid booking's places are released, or null.
  final DateTime? holdExpiresAt;
  final bool payOnsite;

  /// `booking.max_reschedules`, when the server says it.
  final int? rescheduleLimit;

  /// RON-291: the `booking.client_reschedule_enabled` policy, as the server
  /// sends it on each booking. When false the app offers no Reschedule.
  final bool clientRescheduleEnabled;
  final List<BookingItem> items;

  bool get isPendingPayment => status == 'pending_payment';

  /// Whether [item] may still be rescheduled as far as the app can tell. The
  /// server decides in the end (notice period, open slots).
  bool canReschedule(BookingItem item) {
    if (!clientRescheduleEnabled) return false;
    if (!item.isBooked) return false;
    final limit = rescheduleLimit;
    return limit == null || item.rescheduleCount < limit;
  }
}

/// One question on a Service's questionnaire.
class FormFieldDef {
  const FormFieldDef({
    required this.id,
    required this.type,
    required this.label,
    required this.isRequired,
    required this.options,
    required this.position,
  });

  factory FormFieldDef.fromJson(Map<String, dynamic> json) {
    final rawOptions = json['options'];
    return FormFieldDef(
      id: _wholeNumber(json['id'], 'id'),
      type: _text(json['type'], 'type'),
      label: _text(json['label'], 'label'),
      isRequired: json['required'] == true,
      options: rawOptions is List
          ? [
              for (final option in rawOptions)
                if (option is String) option,
            ]
          : const <String>[],
      position: json['position'] == null
          ? 0
          : _wholeNumber(json['position'], 'position'),
    );
  }

  final int id;

  /// One of the shared field types (see `FORM_FIELD_TYPES` in the contracts).
  final String type;
  final String label;
  final bool isRequired;
  final List<String> options;
  final int position;

  /// Answers are keyed by the question id written as text.
  String get key => id.toString();
}

/// The questionnaire a Service asks before booking.
class BookingForm {
  const BookingForm({
    required this.serviceId,
    required this.formTemplateId,
    required this.version,
    required this.fields,
  });

  factory BookingForm.fromJson(Map<String, dynamic> json) {
    final fields = [
      for (final field in asJsonList(json['fields']))
        FormFieldDef.fromJson(asJsonMap(field)),
    ]..sort((a, b) => a.position.compareTo(b.position));
    return BookingForm(
      serviceId: _wholeNumber(json['serviceId'], 'serviceId'),
      formTemplateId: _wholeNumber(json['formTemplateId'], 'formTemplateId'),
      version: json['version'] == null
          ? 0
          : _wholeNumber(json['version'], 'version'),
      fields: fields,
    );
  }

  final int serviceId;
  final int formTemplateId;
  final int version;
  final List<FormFieldDef> fields;
}

/// A written policy the client reads, and sometimes has to accept, to book.
class PolicySummary {
  const PolicySummary({
    required this.id,
    required this.title,
    required this.body,
    required this.requiresAcceptance,
  });

  factory PolicySummary.fromJson(Map<String, dynamic> json) {
    return PolicySummary(
      id: _wholeNumber(json['id'], 'id'),
      title: _text(json['title'], 'title'),
      body: _text(json['body'], 'body'),
      requiresAcceptance: json['requiresAcceptance'] == true,
    );
  }

  /// The version's own id: this is what a client accepts.
  final int id;
  final String title;

  /// Plain text. Blank lines separate paragraphs; never HTML.
  final String body;
  final bool requiresAcceptance;

  /// The body split into paragraphs at blank lines.
  List<String> get paragraphs => body
      .split(RegExp(r'\r?\n\s*\r?\n'))
      .map((paragraph) => paragraph.trim())
      .where((paragraph) => paragraph.isNotEmpty)
      .toList();
}

/// A file answer once it is stored. The answer holds [fileKey].
class FormUpload {
  const FormUpload({
    required this.fileKey,
    required this.fileName,
    required this.contentType,
    required this.sizeBytes,
  });

  factory FormUpload.fromJson(Map<String, dynamic> json) {
    return FormUpload(
      fileKey: _text(json['fileKey'], 'fileKey'),
      fileName: _text(json['fileName'], 'fileName'),
      contentType: _text(json['contentType'], 'contentType'),
      sizeBytes: _wholeNumber(json['sizeBytes'], 'sizeBytes'),
    );
  }

  final String fileKey;
  final String fileName;
  final String contentType;
  final int sizeBytes;
}
