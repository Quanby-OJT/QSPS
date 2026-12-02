/// What a scanned QR code turned out to be.
sealed class ScannedCode {
  const ScannedCode();
}

/// The code of a document issued by this system: its 22-character token, on
/// its own or at the end of a `/verify/<token>` address.
final class DocumentCode extends ScannedCode {
  const DocumentCode(this.token);

  final String token;
}

/// The code on an e-Receipt: a `/receipts/verify/<token>` address. A receipt's
/// token is not checked for length here: the server decides whether it knows
/// it.
final class ReceiptCode extends ScannedCode {
  const ReceiptCode(this.token);

  final String token;
}

/// Any other text. A document issued by the old system carries its own kind of
/// content, which the server knows how to check; anything else it answers
/// "not found".
final class OtherCode extends ScannedCode {
  const OtherCode(this.content);

  final String content;
}

/// Nothing usable: empty, or far too long to be a document's code.
final class UnreadableCode extends ScannedCode {
  const UnreadableCode();
}

/// The longest content the server accepts for the old system's documents.
const int kMaxOtherCodeLength = 500;

final RegExp _tokenPattern = RegExp(r'^[A-Za-z0-9_-]{22}$');
final RegExp _receiptTokenPattern = RegExp(r'^[A-Za-z0-9_-]{16,128}$');

bool _isToken(String text) => _tokenPattern.hasMatch(text);

/// Works out what [raw], the text of a scanned QR code, is.
///
/// Only the token is taken from an address, and it is sent to this app's own
/// server, so a code that points at some other website cannot send the app
/// anywhere: it is checked like any other and the server says "not found".
ScannedCode parseScannedCode(String raw) {
  final text = raw.trim();
  if (text.isEmpty) return const UnreadableCode();
  if (_isToken(text)) return DocumentCode(text);

  final uri = Uri.tryParse(text);
  if (uri != null &&
      (uri.scheme == 'https' || uri.scheme == 'http') &&
      uri.host.isNotEmpty) {
    final parts = uri.pathSegments.where((part) => part.isNotEmpty).toList();
    final last = parts.isEmpty ? '' : parts.last;
    if (parts.length >= 3 &&
        parts[parts.length - 3] == 'receipts' &&
        parts[parts.length - 2] == 'verify' &&
        _receiptTokenPattern.hasMatch(last)) {
      return ReceiptCode(last);
    }
    if (parts.length >= 2 &&
        parts[parts.length - 2] == 'verify' &&
        _isToken(last)) {
      return DocumentCode(last);
    }
  }

  if (text.length > kMaxOtherCodeLength) return const UnreadableCode();
  return OtherCode(text);
}
