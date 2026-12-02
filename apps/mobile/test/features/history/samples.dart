/// What the booking endpoints send, for the history tests.
library;

Map<String, dynamic> itemJson({int id = 1, String status = 'booked'}) => {
  'id': id,
  'serviceId': 3,
  'serviceName': 'Physical Examination',
  'locationId': 2,
  'locationName': 'Manila',
  'scheduleSlotId': 10,
  'startsAt': '2026-12-03T00:00:00.000Z',
  'endsAt': '2026-12-03T04:00:00.000Z',
  'feeCentavos': 50000,
  'rescheduleCount': 0,
  'status': status,
};

Map<String, dynamic> summaryJson({
  int id = 98,
  String reference = 'QSPS-261202-R98T4S',
  String status = 'paid',
  String clientStatus = 'Paid',
}) => {
  'id': id,
  'referenceNumber': reference,
  'status': status,
  'clientStatus': clientStatus,
  'kind': 'regular',
  'source': 'qsps',
  'totalCentavos': 51500,
  'payOnsite': false,
  'holdExpiresAt': null,
  'cancelReason': null,
  'cancelledAt': null,
  'createdAt': '2026-12-02T01:49:00.000Z',
  'items': [itemJson()],
};

Map<String, dynamic> detailJson({int id = 98}) => {
  ...summaryJson(id: id),
  'payment': {
    'id': 33,
    'amountCentavos': 51500,
    'convenienceFeeCentavos': 1500,
    'providerCode': 'fake',
    'channelCode': 'gcash',
    'channelName': 'GCash',
    'status': 'succeeded',
    'paidAt': '2026-12-02T01:51:00.000Z',
    'createdAt': '2026-12-02T01:50:00.000Z',
  },
  'receipt': {
    'id': 5,
    'paymentId': 33,
    'receiptNumber': 'QSPS-R-261202-000033',
    'verificationToken': 'abcdefghijklmnopqrstuv',
    'issuedAt': '2026-12-02T01:51:00.000Z',
  },
  'documents': [
    {
      'id': 12,
      'bookingItemId': 1,
      'serviceName': 'Physical Examination',
      'documentType': 'pe-medical-certificate',
      'documentNumber': 'PEC-MNL-000012',
      'status': 'valid',
      'issuedAt': '2026-12-03T06:00:00.000Z',
      'validUntil': null,
    },
  ],
};

Map<String, dynamic> documentJson({int id = 12}) => {
  'id': id,
  'documentType': 'pe-medical-certificate',
  'documentNumber': 'PEC-MNL-000012',
  'status': 'valid',
  'issuedAt': '2026-12-03T06:00:00.000Z',
  'validUntil': '2027-12-03',
  'serviceName': 'Physical Examination',
  'locationName': 'Manila',
  'referenceNumber': 'QSPS-261202-R98T4S',
};
