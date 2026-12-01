import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/features/announcements/data/active_announcement.dart';
import 'package:mobile/features/announcements/data/announcement_repository.dart';

/// Where the "announcement before sign-in" step stands (AUTH-4).
enum AnnouncementPhase {
  /// Not started. A launch that began signed in never leaves this phase.
  idle,

  /// Asking the server whether an announcement is showing.
  checking,

  /// There is one; the announcement screen must be shown.
  pending,

  /// Shown and dismissed, or none to show. Sign-in is free.
  done,
}

class AnnouncementFlow {
  const AnnouncementFlow(this.phase, [this.announcement]);

  final AnnouncementPhase phase;

  /// Set while [phase] is [AnnouncementPhase.pending].
  final ActiveAnnouncement? announcement;
}

/// Decides whether the announcement shows on this launch.
///
/// The router starts it when the first session check ends signed out, so an
/// app opened while signed in never asks. It runs once per launch: signing out
/// later does not bring the announcement back.
class AnnouncementFlowNotifier extends Notifier<AnnouncementFlow> {
  /// How long sign-in may wait for the answer.
  static const _timeout = Duration(seconds: 5);

  @override
  AnnouncementFlow build() => const AnnouncementFlow(AnnouncementPhase.idle);

  Future<void> begin() async {
    if (state.phase != AnnouncementPhase.idle) return;
    state = const AnnouncementFlow(AnnouncementPhase.checking);

    try {
      final announcement = await ref
          .read(announcementRepositoryProvider)
          .fetchActive()
          .timeout(_timeout);
      state = announcement == null
          ? const AnnouncementFlow(AnnouncementPhase.done)
          : AnnouncementFlow(AnnouncementPhase.pending, announcement);
    } catch (_) {
      // Whatever went wrong (offline, slow, server error), the announcement is
      // optional and must never stand between the user and sign-in.
      state = const AnnouncementFlow(AnnouncementPhase.done);
    }
  }

  /// The user continued past the announcement.
  void dismiss() {
    state = const AnnouncementFlow(AnnouncementPhase.done);
  }
}

final announcementFlowProvider =
    NotifierProvider<AnnouncementFlowNotifier, AnnouncementFlow>(
      AnnouncementFlowNotifier.new,
    );
