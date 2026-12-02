import 'dart:async';

import 'package:awesome_snackbar_content/awesome_snackbar_content.dart';
import 'package:flutter/material.dart';
import 'package:mobile/features/payments/data/checkout_navigation.dart';
import 'package:mobile/features/payments/presentation/providers/pay_controller.dart';
import 'package:mobile/shared/utils/show_app_snack.dart';
import 'package:url_launcher/url_launcher.dart';
import 'package:webview_flutter/webview_flutter.dart';

/// The provider's hosted checkout, inside the app.
///
/// The screen closes itself when the provider sends the client back to the
/// payment return page (or when the client closes it). It never decides
/// whether the payment worked: the next screen asks the server.
///
/// Addresses that belong to another app (an e-wallet) are opened outside the
/// browser; the wallet app brings the client back with a return link, or the
/// client switches back, and the next screen asks the server either way.
class CheckoutBrowserScreen extends StatefulWidget {
  const CheckoutBrowserScreen({super.key, required this.args});

  final CheckoutArgs args;

  @override
  State<CheckoutBrowserScreen> createState() => _CheckoutBrowserScreenState();
}

class _CheckoutBrowserScreenState extends State<CheckoutBrowserScreen> {
  late final WebViewController _controller;
  bool _loading = true;
  bool _closed = false;
  String? _error;

  int get _paymentId => widget.args.paymentId;

  @override
  void initState() {
    super.initState();
    _controller = WebViewController()
      ..setJavaScriptMode(JavaScriptMode.unrestricted)
      ..setNavigationDelegate(
        NavigationDelegate(
          onNavigationRequest: _onNavigationRequest,
          onPageStarted: (url) {
            if (mounted) setState(() => _loading = true);
            _closeIfReturn(url);
          },
          onPageFinished: (_) {
            if (mounted) setState(() => _loading = false);
          },
          onUrlChange: (change) {
            final url = change.url;
            if (url != null) _closeIfReturn(url);
          },
          onWebResourceError: (error) {
            if (error.isForMainFrame == false || !mounted) return;
            setState(() {
              _loading = false;
              _error =
                  'The payment page could not be loaded. Check your '
                  'connection and try again.';
            });
          },
        ),
      );
    _open();
  }

  /// Opens the checkout address. Some gateways (and the fake one used in
  /// development) send the client straight to the return page, which the
  /// browser would never be asked about because it is the first address.
  void _open() {
    final first = decideCheckoutNavigation(
      widget.args.checkoutUrl,
      paymentId: _paymentId,
    );
    switch (first.step) {
      case CheckoutStep.allow:
        unawaited(_controller.loadRequest(widget.args.checkoutUrl));
      case CheckoutStep.finished:
        WidgetsBinding.instance.addPostFrameCallback((_) => _close());
      case CheckoutStep.openExternally:
        unawaited(_openExternally(first));
      case CheckoutStep.loadPage:
        unawaited(_controller.loadRequest(first.target!));
      case CheckoutStep.block:
        _error = 'This payment page cannot be opened in the app.';
        _loading = false;
    }
  }

  NavigationDecision _onNavigationRequest(NavigationRequest request) {
    final uri = Uri.tryParse(request.url);
    if (uri == null) return NavigationDecision.prevent;

    final decision = decideCheckoutNavigation(uri, paymentId: _paymentId);
    switch (decision.step) {
      case CheckoutStep.allow:
        return NavigationDecision.navigate;
      case CheckoutStep.finished:
        _close();
        return NavigationDecision.prevent;
      case CheckoutStep.openExternally:
        unawaited(_openExternally(decision));
        return NavigationDecision.prevent;
      case CheckoutStep.loadPage:
        unawaited(_controller.loadRequest(decision.target!));
        return NavigationDecision.prevent;
      case CheckoutStep.block:
        return NavigationDecision.prevent;
    }
  }

  void _closeIfReturn(String url) {
    final uri = Uri.tryParse(url);
    if (uri != null && isPaymentReturnUri(uri, paymentId: _paymentId)) {
      _close();
    }
  }

  void _close() {
    if (_closed || !mounted) return;
    _closed = true;
    // Pop directly: the page's own back handling is what sends the system
    // back button to the web page's history first.
    Navigator.of(context).pop();
  }

  Future<void> _openExternally(CheckoutDecision decision) async {
    final target = decision.target;
    if (target == null) return;

    var opened = false;
    try {
      opened = await launchUrl(target, mode: LaunchMode.externalApplication);
    } catch (_) {
      opened = false;
    }
    if (opened || !mounted) return;

    final fallback = decision.fallback;
    if (fallback != null) {
      await _controller.loadRequest(fallback);
      return;
    }
    showAppSnack(
      context,
      title: 'App not found',
      message:
          'The app for this payment could not be opened. Install it, or go '
          'back and choose another way to pay.',
      type: ContentType.warning,
    );
  }

  Future<void> _goBackOrClose() async {
    if (await _controller.canGoBack()) {
      await _controller.goBack();
      return;
    }
    _close();
  }

  void _retry() {
    setState(() {
      _error = null;
      _loading = true;
    });
    _open();
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) unawaited(_goBackOrClose());
      },
      child: Scaffold(
        appBar: AppBar(
          title: const Text('Secure checkout'),
          leading: IconButton(
            tooltip: 'Close and check my payment',
            icon: const Icon(Icons.close),
            onPressed: _close,
          ),
        ),
        body: SafeArea(
          child: Stack(
            children: [
              if (_error == null)
                WebViewWidget(controller: _controller)
              else
                Center(
                  child: Padding(
                    padding: const EdgeInsets.all(24),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Text(
                          _error!,
                          textAlign: TextAlign.center,
                          style: theme.textTheme.bodyMedium,
                        ),
                        const SizedBox(height: 16),
                        FilledButton(
                          onPressed: _retry,
                          child: const Text('Try again'),
                        ),
                        TextButton(
                          onPressed: _close,
                          child: const Text('Close'),
                        ),
                      ],
                    ),
                  ),
                ),
              if (_loading && _error == null)
                const Align(
                  alignment: Alignment.topCenter,
                  child: LinearProgressIndicator(),
                ),
            ],
          ),
        ),
      ),
    );
  }
}
