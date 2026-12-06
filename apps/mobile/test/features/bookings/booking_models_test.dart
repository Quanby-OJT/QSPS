import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/bookings/data/booking_models.dart';

Map<String, dynamic> itemJson({int id = 1, int slotId = 10, int count = 0}) => {
  'id': id,
  'serviceId': 3,
  'serviceName': 'Physical Examination',
  'locationId': 2,
  'locationName': 'Manila',
  'scheduleSlotId': slotId,
  'startsAt': '2026-12-02T00:00:00.000Z',
  'endsAt': '2026-12-02T02:00:00.000Z',
  'feeCentavos': 50000,
  'rescheduleCount': count,
  'status': 'booked',
};

Map<String, dynamic> bookingJson({Object? limit, List<Object?>? items}) => {
  'id': 41,
  'referenceNumber': 'BOQ-2026-000041',
  'status': 'pending_payment',
  'kind': 'regular',
  'totalCentavos': 50000,
  'holdExpiresAt': '2026-12-01T10:00:00.000Z',
  'payOnsite': false,
  'cancelReason': null,
  'cancelledAt': null,
  'createdAt': '2026-12-01T09:00:00.000Z',
  'rescheduleLimit': limit,
  'items': items ?? [itemJson()],
};

void main() {
  group('Booking', () {
    test('reads a booking and its items', () {
      final booking = Booking.fromJson(bookingJson(limit: 2));
      expect(booking.id, 41);
      expect(booking.referenceNumber, 'BOQ-2026-000041');
      expect(booking.isPendingPayment, isTrue);
      expect(booking.totalCentavos, 50000);
      expect(booking.holdExpiresAt, DateTime.utc(2026, 12, 1, 10));
      expect(booking.rescheduleLimit, 2);
      expect(booking.items.single.startsAt, DateTime.utc(2026, 12, 2));
      expect(booking.items.single.serviceName, 'Physical Examination');
    });

    test('a missing hold and limit are null', () {
      final json = bookingJson()
        ..['holdExpiresAt'] = null
        ..remove('rescheduleLimit');
      final booking = Booking.fromJson(json);
      expect(booking.holdExpiresAt, isNull);
      expect(booking.rescheduleLimit, isNull);
    });

    // RON-291: booking.client_reschedule_enabled, sent on each booking.
    test('clientRescheduleEnabled is optional and defaults to true', () {
      final booking = Booking.fromJson(bookingJson());
      expect(booking.clientRescheduleEnabled, isTrue);
      expect(booking.canReschedule(booking.items.single), isTrue);
    });

    test('clientRescheduleEnabled false allows no reschedule', () {
      final json = bookingJson()..['clientRescheduleEnabled'] = false;
      final booking = Booking.fromJson(json);
      expect(booking.clientRescheduleEnabled, isFalse);
      expect(booking.canReschedule(booking.items.single), isFalse);
    });

    test('a missing required field is a format error', () {
      final json = bookingJson()..remove('referenceNumber');
      expect(() => Booking.fromJson(json), throwsFormatException);
    });

    test(
      'an item can be rescheduled while it is booked and under the limit',
      () {
        final booking = Booking.fromJson(
          bookingJson(
            limit: 1,
            items: [itemJson(id: 1, count: 0), itemJson(id: 2, count: 1)],
          ),
        );
        expect(booking.canReschedule(booking.items[0]), isTrue);
        expect(booking.canReschedule(booking.items[1]), isFalse);
      },
    );

    test('with no limit given, any booked item may be tried', () {
      final booking = Booking.fromJson(
        bookingJson(items: [itemJson(count: 9)]),
      );
      expect(booking.canReschedule(booking.items.single), isTrue);
    });

    test('an item that is not booked cannot be rescheduled', () {
      final item = itemJson()..['status'] = 'checked_in';
      final booking = Booking.fromJson(bookingJson(items: [item]));
      expect(booking.canReschedule(booking.items.single), isFalse);
    });
  });

  group('lookups', () {
    test('a slot', () {
      final slot = SlotAvailability.fromJson({
        'id': 5,
        'startsAt': '2026-12-02T00:00:00.000Z',
        'endsAt': '2026-12-02T02:00:00.000Z',
        'remainingCapacity': 0,
        'isAvailable': false,
      });
      expect(slot.id, 5);
      expect(slot.remainingCapacity, 0);
      expect(slot.isAvailable, isFalse);
    });

    test('a service and a location', () {
      final service = BookableService.fromJson({
        'id': 1,
        'name': 'Yellow Card',
        'categoryName': 'Certificates',
        'feeCentavos': 120000,
      });
      expect(service.feeCentavos, 120000);
      final location = BookableLocation.fromJson({
        'id': 2,
        'name': 'Manila',
        'address': 'Port Area',
      });
      expect(location.address, 'Port Area');
    });

    test('a policy splits into paragraphs at blank lines', () {
      final policy = PolicySummary.fromJson({
        'id': 9,
        'title': 'Cancellation',
        'body': 'First part.\n\nSecond part.\r\n\r\n  \n\nThird.',
        'requiresAcceptance': true,
      });
      expect(policy.requiresAcceptance, isTrue);
      expect(policy.paragraphs, ['First part.', 'Second part.', 'Third.']);
    });

    test('an upload', () {
      final upload = FormUpload.fromJson({
        'fileKey': 'form-uploads/pending/u1/x.pdf',
        'fileName': 'passport.pdf',
        'contentType': 'application/pdf',
        'sizeBytes': 1024,
      });
      expect(upload.fileName, 'passport.pdf');
      expect(upload.sizeBytes, 1024);
    });
  });

  group('BookingForm', () {
    test('questions come in position order, with their options', () {
      final form = BookingForm.fromJson({
        'serviceId': 3,
        'formTemplateId': 8,
        'version': 2,
        'fields': [
          {
            'id': 12,
            'type': 'single_choice',
            'label': 'Second',
            'required': false,
            'options': ['A', 'B'],
            'position': 2,
          },
          {
            'id': 11,
            'type': 'text',
            'label': 'First',
            'required': true,
            'options': null,
            'position': 1,
          },
        ],
      });
      expect(form.formTemplateId, 8);
      expect(form.fields.map((field) => field.label), ['First', 'Second']);
      expect(form.fields.first.isRequired, isTrue);
      expect(form.fields.first.options, isEmpty);
      expect(form.fields.last.options, ['A', 'B']);
      expect(form.fields.last.key, '12');
    });
  });
}
