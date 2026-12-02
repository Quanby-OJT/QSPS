/// Which addresses the in-app checkout browser may follow, and when it is
/// finished.
///
/// The app is provider-agnostic, so it cannot know a gateway's own pages. It
/// only knows the address the QSPS server sends the client back to after
/// checkout (the web app's payment return page) and treats arriving there as
/// "checkout is over": the browser closes and the app asks the server what
/// happened. Arriving proves nothing about the payment; the server decides.
library;

/// The path the server sends the client to after checkout, on the web app.
///
/// The same path is claimed by the app as a return link (`/payments/return`),
/// so a payment finished in an e-wallet app can bring the client back here.
const String kPaymentReturnPath = '/payments/return';

/// The scheme of the app's own link, for gateways and wallet apps that return
/// through a custom address: `qsps://app/payments/return?paymentId=12`.
const String kAppLinkScheme = 'qsps';

/// Where the app shows a payment's progress: `/payments/return?paymentId=12`.
String paymentReturnLocation(int paymentId) =>
    '$kPaymentReturnPath?paymentId=$paymentId';

/// The payment number in a return link, or null when there is none.
int? paymentIdFrom(String? value) {
  final id = int.tryParse(value ?? '');
  return id != null && id > 0 ? id : null;
}

/// Whether [uri] is the payment return page for [paymentId].
///
/// The host is deliberately not checked: it differs between local, staging and
/// production, and it proves nothing anyway. A return link for another payment
/// is not this payment's return.
bool isPaymentReturnUri(Uri uri, {required int paymentId}) {
  if (uri.scheme != 'https' &&
      uri.scheme != 'http' &&
      uri.scheme != kAppLinkScheme) {
    return false;
  }
  final path = uri.path.length > 1 && uri.path.endsWith('/')
      ? uri.path.substring(0, uri.path.length - 1)
      : uri.path;
  if (path != kPaymentReturnPath) return false;
  final linked = paymentIdFrom(uri.queryParameters['paymentId']);
  return linked == null || linked == paymentId;
}

/// What the checkout browser does with an address it is about to open.
enum CheckoutStep {
  /// A normal web page: let the browser load it.
  allow,

  /// The return page: close the browser and ask the server about the payment.
  finished,

  /// Another app's address (a wallet app): open it outside the browser.
  openExternally,

  /// An address the browser should not open, but names a web page to load
  /// instead (an app link whose app cannot be found).
  loadPage,

  /// Not something a checkout page should ever open.
  block,
}

/// The decision for one address.
class CheckoutDecision {
  const CheckoutDecision._(this.step, {this.target, this.fallback});

  const CheckoutDecision.allow() : this._(CheckoutStep.allow);

  const CheckoutDecision.finished() : this._(CheckoutStep.finished);

  const CheckoutDecision.block() : this._(CheckoutStep.block);

  const CheckoutDecision.loadPage(Uri page)
    : this._(CheckoutStep.loadPage, target: page);

  const CheckoutDecision.openExternally(Uri target, {Uri? fallback})
    : this._(CheckoutStep.openExternally, target: target, fallback: fallback);

  final CheckoutStep step;

  /// The address to hand to the other app when [step] is `openExternally`, or
  /// the page to load when it is `loadPage`.
  final Uri? target;

  /// A web page to load instead when no app can open [target], if the link
  /// named one.
  final Uri? fallback;
}

/// Schemes a checkout page may not navigate to: they read local data or run
/// code in the page.
const Set<String> _blockedSchemes = {
  'javascript',
  'file',
  'data',
  'content',
  'blob',
  'ftp',
};

final RegExp _schemePattern = RegExp(r'^[A-Za-z][A-Za-z0-9+.\-]*$');

/// Decides what to do with [uri] while paying [paymentId].
CheckoutDecision decideCheckoutNavigation(Uri uri, {required int paymentId}) {
  if (isPaymentReturnUri(uri, paymentId: paymentId)) {
    return const CheckoutDecision.finished();
  }

  final scheme = uri.scheme.toLowerCase();
  if (scheme == 'http' || scheme == 'https' || scheme == 'about') {
    return const CheckoutDecision.allow();
  }
  if (scheme.isEmpty || _blockedSchemes.contains(scheme)) {
    return const CheckoutDecision.block();
  }
  if (scheme == 'intent') return _fromAndroidIntent(uri, paymentId: paymentId);

  // A wallet app's own address, e.g. gcash://pay?token=...
  return CheckoutDecision.openExternally(uri);
}

/// Android's `intent://host/path#Intent;scheme=gcash;package=...;end` form.
///
/// Opening it means opening `gcash://host/path`. When the link also names a
/// web page to use if the app is not installed (`S.browser_fallback_url`), that
/// page is kept as the [CheckoutDecision.fallback].
CheckoutDecision _fromAndroidIntent(Uri uri, {required int paymentId}) {
  String? scheme;
  String? fallbackText;

  for (final part in uri.fragment.split(';')) {
    final equals = part.indexOf('=');
    if (equals <= 0) continue;
    final key = part.substring(0, equals);
    final value = part.substring(equals + 1);
    if (key == 'scheme') scheme = value;
    if (key == 'S.browser_fallback_url') fallbackText = value;
  }

  Uri? fallback;
  if (fallbackText != null) {
    try {
      final parsed = Uri.tryParse(Uri.decodeComponent(fallbackText));
      if (parsed != null &&
          (parsed.scheme == 'https' || parsed.scheme == 'http')) {
        fallback = parsed;
      }
    } catch (_) {
      fallback = null;
    }
  }

  final target = _intentTarget(uri, scheme);
  if (target == null) {
    // Nothing to open, but a web page to use instead.
    if (fallback == null) return const CheckoutDecision.block();
    final page = decideCheckoutNavigation(fallback, paymentId: paymentId);
    return page.step == CheckoutStep.finished
        ? page
        : CheckoutDecision.loadPage(fallback);
  }

  // An intent that points at our own return link is the end of checkout, not
  // another app.
  if (isPaymentReturnUri(target, paymentId: paymentId)) {
    return const CheckoutDecision.finished();
  }
  return CheckoutDecision.openExternally(target, fallback: fallback);
}

Uri? _intentTarget(Uri uri, String? scheme) {
  if (scheme == null || !_schemePattern.hasMatch(scheme)) return null;
  if (scheme.toLowerCase() == 'intent' ||
      _blockedSchemes.contains(scheme.toLowerCase())) {
    return null;
  }
  final port = uri.hasPort ? ':${uri.port}' : '';
  final query = uri.hasQuery ? '?${uri.query}' : '';
  return Uri.tryParse('$scheme://${uri.host}$port${uri.path}$query');
}
