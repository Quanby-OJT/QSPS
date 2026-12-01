/// The public help and contact details the Bureau publishes (ADM-8).
///
/// Every field is optional: the Bureau may publish only some of them, or none
/// yet. Blank values are treated as missing, so the screen never shows an
/// empty row.
class SupportContacts {
  const SupportContacts({this.phone, this.email, this.ticketUrl, this.hours});

  final String? phone;
  final String? email;
  final String? ticketUrl;
  final String? hours;

  factory SupportContacts.fromJson(Map<String, dynamic> json) {
    return SupportContacts(
      phone: _clean(json['phone']),
      email: _clean(json['email']),
      ticketUrl: _clean(json['ticketUrl']),
      hours: _clean(json['hours']),
    );
  }

  /// True when nothing at all has been published.
  bool get isEmpty =>
      phone == null && email == null && ticketUrl == null && hours == null;

  /// A `tel:` link, or null when there is no usable number.
  Uri? get phoneUri {
    final number = phone?.replaceAll(RegExp(r'[^\d+]'), '');
    if (number == null || number.isEmpty) return null;
    return Uri(scheme: 'tel', path: number);
  }

  /// A `mailto:` link, or null when there is no address.
  Uri? get emailUri {
    final address = email;
    if (address == null) return null;
    return Uri(scheme: 'mailto', path: address);
  }

  /// The ticket page, only when it is a real http(s) address. Anything else
  /// (a `javascript:` or `file:` link, say) is never opened.
  Uri? get ticketUri {
    final raw = ticketUrl;
    if (raw == null) return null;
    final uri = Uri.tryParse(raw);
    if (uri == null || !uri.hasAuthority || uri.host.isEmpty) return null;
    if (uri.scheme != 'https' && uri.scheme != 'http') return null;
    return uri;
  }

  static String? _clean(Object? value) {
    if (value is! String) return null;
    final trimmed = value.trim();
    return trimmed.isEmpty ? null : trimmed;
  }
}

/// What the Help screen shows: the contact details, or a failure to load them.
class SupportLookup {
  const SupportLookup.loaded(SupportContacts this.contacts) : failed = false;
  const SupportLookup.failed() : contacts = null, failed = true;

  final SupportContacts? contacts;
  final bool failed;
}
