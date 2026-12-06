import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/network/network_status.dart';
import 'package:mobile/core/widgets/offline_banner.dart';
import 'package:mobile/features/account_deletion/data/account_deletion_repository.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/shared/widgets/app_toast.dart';
import 'package:mobile/shared/widgets/app_states.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/shared/widgets/app_text.dart';

/// AUTH-5: a client deletes their own account. Sign-in is disabled and
/// personal details are removed; bookings, payments, receipts and documents
/// are kept as government records.
class DeleteAccountScreen extends ConsumerStatefulWidget {
  const DeleteAccountScreen({super.key});

  @override
  ConsumerState<DeleteAccountScreen> createState() =>
      _DeleteAccountScreenState();
}

class _DeleteAccountScreenState extends ConsumerState<DeleteAccountScreen> {
  final _password = TextEditingController();
  final _confirm = TextEditingController();
  bool _obscure = true;
  bool _busy = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _password.addListener(_changed);
    _confirm.addListener(_changed);
  }

  void _changed() => setState(() {});

  @override
  void dispose() {
    _password.dispose();
    _confirm.dispose();
    super.dispose();
  }

  bool _ready(AccountDeletionInfo info) =>
      !_busy &&
      _confirm.text.trim() == 'DELETE' &&
      (!info.hasPassword || _password.text.isNotEmpty);

  Future<void> _submit(AccountDeletionInfo info) async {
    // Read-only offline mode (R023): saving needs the server.
    if (!ensureOnline(context)) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await ref
          .read(accountDeletionRepositoryProvider)
          .deleteAccount(password: info.hasPassword ? _password.text : null);
    } on AccountDeletionFailure catch (failure) {
      if (mounted) {
        setState(() {
          _error = failure.message;
          _busy = false;
        });
      }
      return;
    }
    // The server already ended every session; this clears the phone and the
    // router goes to the sign-in screen.
    await ref.read(authStateProvider.notifier).signOut();
    // This screen is gone by now, so the toast goes through the app-wide
    // messenger.
    AppToast.success(null, 'Your account was deleted.');
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final info = ref.watch(accountDeletionInfoProvider);

    return Scaffold(
      appBar: AppBar(title: const AppText(AppString.deleteAccount)),
      body: info.when(
        loading: () => AppSkeletonList(
          semanticLabel: 'Loading',
          itemCount: 2,
          padding: const EdgeInsets.all(AppSpacing.s16),
          itemBuilder: (_, _) => const SkeletonCard(lines: 2, showChip: false),
        ),
        error: (_, _) => ListView(
          padding: const EdgeInsets.all(AppSpacing.s24),
          children: [
            ErrorState(
              message:
                  "Couldn't load this page. Check your connection and try "
                  'again.',
              onRetry: () => ref.invalidate(accountDeletionInfoProvider),
            ),
          ],
        ),
        data: (data) {
          if (!data.allowed) {
            return const Center(
              child: Padding(
                padding: EdgeInsets.all(24),
                child: AppText(
                  AppString.thisAccountCannotBeDeletedFrom,
                  textAlign: TextAlign.center,
                ),
              ),
            );
          }
          return ListView(
            padding: const EdgeInsets.all(16),
            children: [
              AppText(
                AppString.deletingYourAccountSignsYouOut,
                style: theme.textTheme.bodyMedium,
              ),
              const SizedBox(height: 12),
              AppText(
                AppString.yourBookingsPaymentsReceiptsAndIssued,
                style: theme.textTheme.bodyMedium?.copyWith(
                  color: theme.colorScheme.onSurface.withValues(alpha: 0.7),
                ),
              ),
              const SizedBox(height: 24),
              if (data.hasPassword)
                TextField(
                  controller: _password,
                  obscureText: _obscure,
                  autofillHints: const [AutofillHints.password],
                  decoration: InputDecoration(
                    labelText: 'Password',
                    border: const OutlineInputBorder(),
                    suffixIcon: IconButton(
                      tooltip: _obscure ? 'Show password' : 'Hide password',
                      icon: Icon(
                        _obscure ? Icons.visibility : Icons.visibility_off,
                      ),
                      onPressed: () => setState(() => _obscure = !_obscure),
                    ),
                  ),
                )
              else
                Text(
                  context.l10n.forYourSecurityYouMustHave(
                    data.recentSignInMinutes,
                  ),
                  style: theme.textTheme.bodySmall,
                ),
              const SizedBox(height: 16),
              TextField(
                controller: _confirm,
                autocorrect: false,
                textCapitalization: TextCapitalization.characters,
                decoration: const InputDecoration(
                  labelText: 'Type DELETE to confirm',
                  border: OutlineInputBorder(),
                ),
              ),
              if (_error != null) ...[
                const SizedBox(height: 12),
                Text(_error!, style: TextStyle(color: theme.colorScheme.error)),
              ],
              const SizedBox(height: 24),
              FilledButton(
                style: FilledButton.styleFrom(
                  backgroundColor: theme.colorScheme.error,
                  foregroundColor: theme.colorScheme.onError,
                ),
                onPressed: _ready(data) && !ref.watch(isOfflineProvider)
                    ? () => _submit(data)
                    : null,
                child: Text(_busy ? 'Deleting...' : 'Delete my account'),
              ),
              const OfflineActionNote(),
            ],
          );
        },
      ),
    );
  }
}
