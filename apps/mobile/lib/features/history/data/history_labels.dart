/// Words for the statuses and types the server sends as codes.
library;

/// "Waiting for payment", for a booking's exact status.
String bookingStatusLabel(String status) {
  switch (status) {
    case 'pending_approval':
      return 'Waiting for approval';
    case 'pending_payment':
      return 'Waiting for payment';
    case 'paid':
      return 'Paid';
    case 'completed':
      return 'Completed';
    case 'cancelled':
      return 'Cancelled';
    case 'rejected':
      return 'Rejected';
    case 'forfeited':
      return 'Forfeited';
    case 'refund_requested':
      return 'Refund requested';
    case 'refunded':
      return 'Refunded';
    default:
      return _sentence(status);
  }
}

/// "In assessment", for one Service on a booking.
String itemStatusLabel(String status) {
  switch (status) {
    case 'booked':
      return 'Booked';
    case 'checked_in':
      return 'Checked in';
    case 'in_assessment':
      return 'In assessment';
    case 'returned':
      return 'Returned';
    case 'cleared':
      return 'Cleared';
    case 'pending_head_approval':
      return 'Waiting for head approval';
    case 'issued':
      return 'Document issued';
    case 'rejected':
      return 'Rejected';
    case 'no_show':
      return 'Did not show up';
    default:
      return _sentence(status);
  }
}

/// "Sanitary permit", for a document's type.
String documentTypeLabel(String type) {
  switch (type) {
    case 'pe-medical-certificate':
      return 'Medical certificate';
    case 'icv-record':
      return 'Vaccination record (ICV)';
    case 'medical-exemption':
      return 'Medical exemption certificate';
    case 'sanitary-permit':
      return 'Sanitary permit';
    case 'ship-sanitation':
      return 'Ship sanitation certificate';
    case 'food-safety-training':
      return 'Food safety training certificate';
    case 'haccp':
      return 'HACCP certificate';
    case 'human-remains':
      return 'Human remains certificate';
    case 'biological-certification':
      return 'Biological substance certification';
    case 'biological-permit':
      return 'Biological substance permit';
    case 'food-export-certificate':
      return 'Food export certificate';
    case 'water-analysis-certificate':
      return 'Water analysis certificate';
    default:
      return _sentence(type);
  }
}

/// "Valid", for a document's stored status. A scan can also say `expired`.
String documentStatusLabel(String status) {
  switch (status) {
    case 'valid':
      return 'Valid';
    case 'revoked':
      return 'Revoked';
    case 'superseded':
      return 'Replaced by a newer document';
    case 'expired':
      return 'Expired';
    default:
      return _sentence(status);
  }
}

/// "Paid", for a payment's status.
String paymentStatusLabel(String status) {
  switch (status) {
    case 'initiated':
    case 'pending':
      return 'Waiting for confirmation';
    case 'succeeded':
      return 'Paid';
    case 'failed':
      return 'Did not go through';
    case 'expired':
      return 'Expired';
    case 'refunded':
      return 'Refunded';
    default:
      return _sentence(status);
  }
}

/// A code turned into a sentence: "some_code" becomes "Some code".
String _sentence(String code) {
  final words = code.replaceAll(RegExp(r'[_-]+'), ' ').trim();
  if (words.isEmpty) return code;
  return words[0].toUpperCase() + words.substring(1);
}
