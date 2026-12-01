import 'dart:async';

import 'package:awesome_snackbar_content/awesome_snackbar_content.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/navigation/app_router.dart';
import 'package:mobile/features/auth/data/auth_repository.dart';
import 'package:mobile/features/auth/presentation/utils/auth_error_message.dart';
import 'package:mobile/shared/widgets/app_button.dart';

/// Shown after sign-up when the account must verify its email first (MOB-1).
///
/// The backend sends a link to the web app's /verify-email page. The user
/// opens it, then comes back here and signs in.
class CheckEmailScreen extends ConsumerStatefulWidget {
  const CheckEmailScreen({super.key, this.email});

  /// The address the link was sent to. It travels as route data, not in the
  /// route's address, so it never reaches navigation logs or analytics. Null
  /// when the screen is reopened without it (for example after a restart).
  final String? email;

  @override
  ConsumerState<CheckEmailScreen> createState() => _CheckEmailScreenState();
}

class _CheckEmailScreenState extends ConsumerState<CheckEmailScreen> {
  /// Keeps the resend button from being tapped in a row. The server also
  /// limits how many emails one address can request.
  static const _cooldownSeconds = 30;

  Timer? _timer;
  int _secondsLeft = 0;
  bool _sending = false;

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  void _startCooldown() {
    _timer?.cancel();
    setState(() => _secondsLeft = _cooldownSeconds);
    _timer = Timer.periodic(const Duration(seconds: 1), (timer) {
      if (!mounted) {
        timer.cancel();
        return;
      }
      setState(() => _secondsLeft--);
      if (_secondsLeft <= 0) timer.cancel();
    });
  }

  void _showSnack({
    required String title,
    required String message,
    required ContentType type,
  }) {
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(
        SnackBar(
          elevation: 0,
          behavior: SnackBarBehavior.floating,
          backgroundColor: Colors.transparent,
          content: AwesomeSnackbarContent(
            title: title,
            message: message,
            contentType: type,
          ),
        ),
      );
  }

  Future<void> _resend() async {
    final email = widget.email;
    if (email == null || _sending || _secondsLeft > 0) return;

    setState(() => _sending = true);
    try {
      await ref
          .read(authRepositoryProvider)
          .resendVerificationEmail(email: email);
      if (!mounted) return;
      _startCooldown();
      _showSnack(
        title: 'Email sent',
        message: 'Check your inbox for the new link.',
        type: ContentType.success,
      );
    } catch (error) {
      if (!mounted) return;
      _showSnack(
        title: 'Could not send',
        message: authErrorMessage(error),
        type: ContentType.failure,
      );
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final email = widget.email;

    return Scaffold(
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.symmetric(horizontal: 24),
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Icon(
                  Icons.mark_email_read_outlined,
                  size: 64,
                  color: theme.colorScheme.primary,
                ),
                const SizedBox(height: 32),
                Text(
                  'Check your email',
                  style: theme.textTheme.headlineLarge?.copyWith(
                    fontWeight: FontWeight.w600,
                    color: theme.colorScheme.onSurface.withValues(alpha: 0.9),
                    letterSpacing: -0.5,
                    height: 1.1,
                  ),
                  textAlign: TextAlign.center,
                ),
                const SizedBox(height: 8),
                Text(
                  email == null
                      ? 'We sent you a verification link. Open it, then '
                            'come back and sign in.'
                      : 'We sent a verification link to $email. Open it, '
                            'then come back and sign in.',
                  style: theme.textTheme.bodyLarge?.copyWith(
                    color: theme.colorScheme.onSurface.withValues(alpha: 0.6),
                    height: 1.47,
                  ),
                  textAlign: TextAlign.center,
                ),
                const SizedBox(height: 48),
                if (email != null) ...[
                  AppButton(
                    isSecondary: true,
                    isLoading: _sending,
                    onPressed: _secondsLeft > 0 ? null : _resend,
                    child: Text(
                      _secondsLeft > 0
                          ? 'Resend in ${_secondsLeft}s'
                          : 'Resend email',
                    ),
                  ),
                  const SizedBox(height: 12),
                ],
                AppButton(
                  onPressed: () => context.go(AppRoutes.login),
                  child: const Text('Back to Sign In'),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
