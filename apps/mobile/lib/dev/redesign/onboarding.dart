import 'package:flutter/material.dart';

import 'auth_screens.dart';
import 'certificate.dart';
import 'harbor.dart';

/// Onboarding: the three real slides (Welcome, Your Account, Secure and Personal).
class RedesignOnboarding extends StatefulWidget {
  const RedesignOnboarding({super.key});

  @override
  State<RedesignOnboarding> createState() => _RedesignOnboardingState();
}

class _RedesignOnboardingState extends State<RedesignOnboarding> {
  final _controller = PageController();
  int _page = 0;

  static const _slides = <(String, String)>[
    ('Welcome to QSPS', 'The Bureau of Quarantine service portal, for booking, paying and collecting your documents.'),
    ('Your Account', 'Register once, verify your email, and keep every booking, receipt and certificate in one place.'),
    ('Secure & Personal', 'Sign in to keep your data safe and access your documents, each with a QR code anyone can verify.'),
  ];

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  void _next() {
    if (_page < _slides.length - 1) {
      _controller.nextPage(duration: const Duration(milliseconds: 280), curve: Curves.easeOut);
    } else {
      Navigator.of(context).pushReplacement(harborRoute(const RedesignSignIn()));
    }
  }

  @override
  Widget build(BuildContext context) {
    final h = Harbor.of(context);
    return Scaffold(
      body: SafeArea(
        child: Column(children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 8, 8, 0),
            child: Row(children: [
              const Seal(height: 32),
              const Spacer(),
              TextButton(
                onPressed: () => Navigator.of(context).pushReplacement(harborRoute(const RedesignSignIn())),
                style: TextButton.styleFrom(minimumSize: const Size(48, 48)),
                child: Text('Skip', style: HText.label(context).copyWith(color: h.text2)),
              ),
            ]),
          ),
          Expanded(
            child: PageView.builder(
              controller: _controller,
              itemCount: _slides.length,
              onPageChanged: (i) => setState(() => _page = i),
              itemBuilder: (context, i) => Padding(
                padding: const EdgeInsets.symmetric(horizontal: 24),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Expanded(child: Center(child: SingleChildScrollView(child: _Visual(i)))),
                  const SizedBox(height: 16),
                  Text(_slides[i].$1, style: HText.title(context)),
                  const SizedBox(height: 8),
                  Text(_slides[i].$2, style: HText.desc(context)),
                  const SizedBox(height: 24),
                ]),
              ),
            ),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(24, 0, 24, 24),
            child: Row(children: [
              Row(children: [
                for (var i = 0; i < _slides.length; i++)
                  AnimatedContainer(
                    duration: const Duration(milliseconds: 200),
                    curve: Curves.easeOut,
                    margin: const EdgeInsets.only(right: 8),
                    width: i == _page ? 24 : 8,
                    height: 8,
                    decoration: BoxDecoration(color: i == _page ? h.link : h.lineStrong, borderRadius: BorderRadius.circular(4)),
                  ),
              ]),
              const Spacer(),
              HButton(_page == _slides.length - 1 ? 'Get started' : 'Next', expand: false, onPressed: _next),
            ]),
          ),
        ]),
      ),
    );
  }
}

class _Visual extends StatelessWidget {
  const _Visual(this.i);
  final int i;

  @override
  Widget build(BuildContext context) {
    final h = Harbor.of(context);
    return switch (i) {
      0 => const Certificate(compact: true),
      1 => HCard(
        padding: const EdgeInsets.all(20),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          const StatusDot('Awaiting payment', Tone.warn),
          const SizedBox(height: 12),
          Text('Yellow fever vaccination', style: HText.h2(context)),
          const SizedBox(height: 4),
          Text('Mon, 14 Dec, 9:30 am · NAIA Terminal 3', style: HText.small(context)),
          const SizedBox(height: 16),
          const CapacityBar(0.5, highlight: true),
          const SizedBox(height: 16),
          Text('PHP 800.00', style: HText.num(context, size: 24, medium: true)),
        ]),
      ),
      _ => Center(
        child: Container(
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(24), border: Border.all(color: h.line)),
          child: const SampleQr(size: 200),
        ),
      ),
    };
  }
}
