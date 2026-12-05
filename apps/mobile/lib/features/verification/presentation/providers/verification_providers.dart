import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/features/bookings/data/booking_failures.dart';
import 'package:mobile/features/bookings/presentation/providers/bookings_providers.dart';
import 'package:mobile/features/verification/data/scan_parser.dart';
import 'package:mobile/features/verification/data/verification_failures.dart';
import 'package:mobile/features/verification/data/verification_models.dart';
import 'package:mobile/features/verification/data/verification_repository.dart';
import 'package:mobile/features/verification/presentation/widgets/camera_scanner_view.dart';
import 'package:mobile/features/verification/presentation/widgets/scanner_types.dart';
import 'package:mobile/services/api/api_client.dart';

final verificationRepositoryProvider = Provider<VerificationRepository>((ref) {
  return VerificationRepository(ref.watch(dioProvider));
});

/// What to check: scanned text, or a document number with its code. A record,
/// so that two equal requests are one request to the provider.
typedef VerifyRequest = ({
  String? scanned,
  String? documentNumber,
  String? code,
});

VerifyRequest scannedRequest(String raw) =>
    (scanned: raw, documentNumber: null, code: null);

VerifyRequest typedRequest({
  required String documentNumber,
  required String code,
}) => (scanned: null, documentNumber: documentNumber, code: code);

/// How a check came out, when the server answered.
sealed class VerificationOutcome {
  const VerificationOutcome();
}

/// A document of ours, with its status: valid, revoked, replaced or expired.
final class Verified extends VerificationOutcome {
  const Verified(this.document);

  final DocumentVerification document;
}

/// An e-Receipt, with whether it is still good.
final class ReceiptVerified extends VerificationOutcome {
  const ReceiptVerified(this.receipt);

  final ReceiptVerification receipt;
}

/// Not something that can be verified, with the reason to show.
final class NotVerifiable extends VerificationOutcome {
  const NotVerifiable(this.message, {this.title = kCannotVerifyTitle});

  final String message;

  /// The headline above [message].
  final String title;
}

const String kCannotVerifyTitle = 'Cannot verify this code';

/// The headline when a scanned e-Receipt code is not one the server issued.
const String kInvalidReceiptTitle = 'Invalid e-Receipt';

const String kReceiptNotFoundMessage =
    'This e-Receipt was not issued by the Bureau of Quarantine, or its code '
    'was changed. Do not accept it as proof of payment.';

const String kUnreadableCodeMessage =
    'This code could not be read as a document. Scan it again, or type the '
    'document number and code instead.';

/// Checks a scanned or typed code.
///
/// A code that is not a document, or that the server does not know, is an
/// answer ([NotVerifiable]); no connection, a busy server or an unreadable
/// reply is a failure the client can retry.
final verificationProvider = FutureProvider.autoDispose
    .family<Lookup<VerificationOutcome>, VerifyRequest>((ref, request) async {
      final repository = ref.watch(verificationRepositoryProvider);
      try {
        final scanned = request.scanned;
        if (scanned == null) {
          final document = await repository.byNumberAndCode(
            documentNumber: request.documentNumber ?? '',
            code: request.code ?? '',
          );
          return Lookup<VerificationOutcome>.loaded(Verified(document));
        }
        switch (parseScannedCode(scanned)) {
          case UnreadableCode():
            return const Lookup<VerificationOutcome>.loaded(
              NotVerifiable(kUnreadableCodeMessage),
            );
          case ReceiptCode(:final token):
            try {
              return Lookup<VerificationOutcome>.loaded(
                ReceiptVerified(await repository.receiptByToken(token)),
              );
            } on VerificationNotFound {
              return const Lookup<VerificationOutcome>.loaded(
                NotVerifiable(
                  kReceiptNotFoundMessage,
                  title: kInvalidReceiptTitle,
                ),
              );
            }
          case DocumentCode(:final token):
            return Lookup<VerificationOutcome>.loaded(
              Verified(await repository.byToken(token)),
            );
          case OtherCode(:final content):
            return Lookup<VerificationOutcome>.loaded(
              Verified(await repository.byOtherContent(content)),
            );
        }
      } on VerificationNotFound catch (error) {
        return Lookup<VerificationOutcome>.loaded(NotVerifiable(error.message));
      } on VerificationInvalidInput catch (error) {
        return Lookup<VerificationOutcome>.loaded(NotVerifiable(error.message));
      } on BookingFailure catch (error) {
        return Lookup<VerificationOutcome>.failed(error.message);
      } catch (_) {
        return const Lookup<VerificationOutcome>.failed(
          'Something went wrong. Please try again.',
        );
      }
    });

/// Builds the live camera view. Tests replace this, because the real one needs
/// the phone's camera.
final scannerViewBuilderProvider = Provider<ScannerViewBuilder>(
  (ref) => buildCameraScannerView,
);

/// The time, as the scanner reads it. Tests replace this to move time on.
final scannerClockProvider = Provider<DateTime Function()>(
  (ref) => DateTime.now,
);
