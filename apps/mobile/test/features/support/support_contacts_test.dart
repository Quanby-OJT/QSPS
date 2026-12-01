import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/support/data/support_contacts.dart';

void main() {
  group('SupportContacts.fromJson', () {
    test('reads every published field', () {
      final contacts = SupportContacts.fromJson({
        'phone': '+63 2 8123 4567',
        'email': 'help@boq.gov.ph',
        'ticketUrl': 'https://boq.gov.ph/tickets',
        'hours': 'Mon-Fri, 8am-5pm',
      });

      expect(contacts.phone, '+63 2 8123 4567');
      expect(contacts.email, 'help@boq.gov.ph');
      expect(contacts.ticketUrl, 'https://boq.gov.ph/tickets');
      expect(contacts.hours, 'Mon-Fri, 8am-5pm');
      expect(contacts.isEmpty, isFalse);
    });

    test('nulls, blanks and wrong types count as not published', () {
      final contacts = SupportContacts.fromJson({
        'phone': null,
        'email': '   ',
        'ticketUrl': 42,
      });

      expect(contacts.phone, isNull);
      expect(contacts.email, isNull);
      expect(contacts.ticketUrl, isNull);
      expect(contacts.hours, isNull);
      expect(contacts.isEmpty, isTrue);
    });

    test('values are trimmed', () {
      final contacts = SupportContacts.fromJson({'email': ' a@b.ph '});
      expect(contacts.email, 'a@b.ph');
    });
  });

  group('links', () {
    test('phoneUri keeps digits and a leading plus only', () {
      final uri = SupportContacts.fromJson({
        'phone': '+63 (2) 8123-4567',
      }).phoneUri;
      expect(uri.toString(), 'tel:+63281234567');
    });

    test('phoneUri is null without digits', () {
      expect(SupportContacts.fromJson({'phone': 'call us'}).phoneUri, isNull);
      expect(const SupportContacts().phoneUri, isNull);
    });

    test('emailUri builds a mailto link', () {
      final uri = SupportContacts.fromJson({
        'email': 'help@boq.gov.ph',
      }).emailUri;
      expect(uri.toString(), 'mailto:help@boq.gov.ph');
    });

    test('ticketUri accepts http and https only', () {
      Uri? ticket(String url) =>
          SupportContacts.fromJson({'ticketUrl': url}).ticketUri;

      expect(ticket('https://boq.gov.ph/t'), isNotNull);
      expect(ticket('http://boq.gov.ph/t'), isNotNull);
      expect(ticket('javascript:alert(1)'), isNull);
      expect(ticket('file:///etc/passwd'), isNull);
      expect(ticket('intent://x#Intent;end'), isNull);
      expect(ticket('not a url'), isNull);
      expect(ticket('https://'), isNull);
    });
  });
}
