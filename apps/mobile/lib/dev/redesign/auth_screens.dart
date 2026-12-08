import 'package:flutter/material.dart';
import 'package:mobile/core/constants/privacy_notice_constants.dart';

import 'harbor.dart';
import 'nav_shell.dart';

class _AuthPage extends StatelessWidget {
  const _AuthPage({required this.children, this.back = false});
  final List<Widget> children;
  final bool back;

  @override
  Widget build(BuildContext context) => Scaffold(
    body: Column(children: [
      const _NavyBand(),
      Expanded(child: SafeArea(top: false, child: ListView(padding: const EdgeInsets.fromLTRB(24, 24, 24, 32), children: children))),
    ]),
  );
}

/// Navy top band with the seal, matching the web identity. Back arrow sits on it when pushed.
class _NavyBand extends StatelessWidget {
  const _NavyBand();

  @override
  Widget build(BuildContext context) {
    final h = Harbor.of(context);
    return Container(
      color: h.navy,
      padding: EdgeInsets.fromLTRB(8, MediaQuery.paddingOf(context).top + 8, 24, 16),
      child: Row(children: [
        if (Navigator.of(context).canPop())
          IconButton(icon: const Icon(Icons.arrow_back, color: Colors.white), tooltip: 'Back', onPressed: () => Navigator.of(context).pop())
        else
          const SizedBox(width: 16),
        const Seal(height: 40),
        const SizedBox(width: 12),
        Expanded(child: Text('Bureau of Quarantine', style: HText.label(context).copyWith(fontSize: 16, color: Colors.white))),
      ]),
    );
  }
}

/// Sign in. Email, password, the Turnstile slot, then the links.
class RedesignSignIn extends StatelessWidget {
  const RedesignSignIn({super.key});

  @override
  Widget build(BuildContext context) {
    final h = Harbor.of(context);
    Widget link(String lead, String action, VoidCallback onTap) => Padding(
      padding: const EdgeInsets.only(bottom: 4),
      child: Wrap(crossAxisAlignment: WrapCrossAlignment.center, children: [
        Text('$lead ', style: HText.small(context)),
        TextButton(onPressed: onTap, style: TextButton.styleFrom(minimumSize: const Size(48, 48), padding: const EdgeInsets.symmetric(horizontal: 4)), child: Text(action, style: HText.label(context).copyWith(color: h.link))),
      ]),
    );
    return _AuthPage(children: [
      const ScreenTitle('Sign in'),
      const SizedBox(height: 24),
      const HField(label: 'Email', initial: 'juan.delacruz@example.ph', keyboard: TextInputType.emailAddress),
      const SizedBox(height: 16),
      HField(
        label: 'Password',
        initial: 'correct horse',
        obscure: true,
        trailing: GestureDetector(onTap: () {}, child: Padding(padding: const EdgeInsets.symmetric(vertical: 12), child: Text('Forgot password', style: HText.label(context).copyWith(color: h.link)))),
      ),
      const SizedBox(height: 16),
      const TurnstileSlot(),
      const SizedBox(height: 24),
      HButton('Sign in', onPressed: () => Navigator.of(context).pushReplacement(harborRoute(const HarborShell()))),
      const SizedBox(height: 24),
      Divider(color: h.line, height: 1),
      const SizedBox(height: 16),
      link('No account yet?', 'Create an account', () => Navigator.of(context).push(harborRoute(const RedesignCreateAccount()))),
      link('Had an account in the old BOQ system?', 'Claim it', () {}),
    ]);
  }
}

/// Create account, with the real Privacy Notice and a consent checkbox.
class RedesignCreateAccount extends StatefulWidget {
  const RedesignCreateAccount({super.key});

  @override
  State<RedesignCreateAccount> createState() => _RedesignCreateAccountState();
}

class _RedesignCreateAccountState extends State<RedesignCreateAccount> {
  bool _consent = false;

  @override
  Widget build(BuildContext context) {
    final h = Harbor.of(context);
    return _AuthPage(back: true, children: [
      const ScreenTitle('Create an account', description: 'One account for all your BOQ bookings, receipts and certificates.'),
      const SizedBox(height: 24),
      const HField(label: 'Name'),
      const SizedBox(height: 16),
      const HField(label: 'Email', keyboard: TextInputType.emailAddress),
      const SizedBox(height: 16),
      const HField(label: 'Password', obscure: true, hint: 'Use at least 8 characters.'),
      const SizedBox(height: 24),
      Text('Privacy notice', style: HText.h2(context)),
      const SizedBox(height: 8),
      Container(
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(color: h.sunken, borderRadius: BorderRadius.circular(12)),
        child: Text(PrivacyNoticeConstants.text, style: HText.body(context).copyWith(height: 1.6)),
      ),
      const SizedBox(height: 8),
      InkWell(
        onTap: () => setState(() => _consent = !_consent),
        borderRadius: BorderRadius.circular(12),
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 56),
          child: Row(children: [
            Checkbox(value: _consent, onChanged: (v) => setState(() => _consent = v ?? false), activeColor: h.action),
            Expanded(child: Text('I have read and accept the privacy notice above.', style: HText.body(context))),
          ]),
        ),
      ),
      const SizedBox(height: 16),
      const TurnstileSlot(),
      const SizedBox(height: 24),
      HButton(
        'Create account',
        onPressed: _consent
            ? () => showHarborSheet<void>(
                context,
                (c) => Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text('Check your email', style: HText.h2(c)),
                  const SizedBox(height: 4),
                  Text("We've sent a link to verify your email address.", style: HText.desc(c)),
                  const SizedBox(height: 16),
                  HButton('Back to sign in', onPressed: () {
                    Navigator.pop(c);
                    Navigator.of(context).pop();
                  }),
                ]),
              )
            : null,
      ),
    ]);
  }
}
