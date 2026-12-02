import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/verification/data/scan_parser.dart';

import 'fakes.dart';

void main() {
  group('a document\'s QR code', () {
    test('is its 22-character token on its own', () {
      final code = parseScannedCode(token);
      expect(code, isA<DocumentCode>());
      expect((code as DocumentCode).token, token);
    });

    test('is the token at the end of a /verify address', () {
      final code = parseScannedCode('https://qsps.boq.gov.ph/verify/$token');
      expect((code as DocumentCode).token, token);
    });

    test('works on any host and with a trailing slash or query', () {
      expect(
        (parseScannedCode('http://localhost:3001/verify/$token/')
                as DocumentCode)
            .token,
        token,
      );
      expect(
        (parseScannedCode('https://example.com/en/verify/$token?x=1#top')
                as DocumentCode)
            .token,
        token,
      );
    });

    test('ignores spaces and line breaks around it', () {
      expect(parseScannedCode('  $token\n'), isA<DocumentCode>());
    });

    test('accepts the letters, digits, dash and underscore of base64url', () {
      expect(parseScannedCode('abc-DEF_123-abc-DEF_12'), isA<DocumentCode>());
    });
  });

  group('an e-Receipt\'s QR code', () {
    test('is a /receipts/verify address', () {
      final code = parseScannedCode(
        'https://qsps.boq.gov.ph/receipts/verify/$token',
      );
      expect(code, isA<ReceiptCode>());
      expect((code as ReceiptCode).token, token);
    });
  });

  group('an e-Receipt\'s token', () {
    test('may be longer than a document\'s', () {
      final long = 'A' * 43;
      final code = parseScannedCode('https://x.test/receipts/verify/$long');
      expect((code as ReceiptCode).token, long);
    });

    test('is never read as a document\'s', () {
      final long = 'A' * 43;
      expect(parseScannedCode('https://x.test/verify/$long'), isA<OtherCode>());
    });

    test('with unsafe characters is other content', () {
      expect(
        parseScannedCode('https://x.test/receipts/verify/abc'),
        isA<OtherCode>(),
      );
    });
  });

  group('anything else', () {
    test('a token of the wrong length is other content', () {
      expect(parseScannedCode('AbCdEf'), isA<OtherCode>());
      expect(parseScannedCode('${token}X'), isA<OtherCode>());
    });

    test('an address that is not a verify address is other content', () {
      final code = parseScannedCode('https://example.com/page/$token');
      expect(code, isA<OtherCode>());
      expect((code as OtherCode).content, 'https://example.com/page/$token');
    });

    test('a verify address with a bad token is other content', () {
      expect(
        parseScannedCode('https://qsps.boq.gov.ph/verify/not-a-token'),
        isA<OtherCode>(),
      );
    });

    test('a non-web address is never read as a token address', () {
      expect(parseScannedCode('ftp://host/verify/$token'), isA<OtherCode>());
      expect(parseScannedCode('javascript:verify/$token'), isA<OtherCode>());
    });

    test('plain text from the old system is passed on as it is', () {
      final code = parseScannedCode('BOQ|2019|000123|JUAN DELA CRUZ');
      expect((code as OtherCode).content, 'BOQ|2019|000123|JUAN DELA CRUZ');
    });

    test('empty text is unreadable', () {
      expect(parseScannedCode(''), isA<UnreadableCode>());
      expect(parseScannedCode('  \n '), isA<UnreadableCode>());
    });

    test('text longer than the server accepts is unreadable', () {
      expect(
        parseScannedCode('x' * (kMaxOtherCodeLength + 1)),
        isA<UnreadableCode>(),
      );
      expect(parseScannedCode('x' * kMaxOtherCodeLength), isA<OtherCode>());
    });
  });
}
