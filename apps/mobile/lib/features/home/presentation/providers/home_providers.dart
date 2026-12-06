import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/features/announcements/data/active_announcement.dart';
import 'package:mobile/features/announcements/data/announcement_repository.dart';

/// The announcement shown on the Home tab, or null when none is active.
///
/// A failed request is an error, so the section shows "try again" instead of
/// silently claiming there is nothing to read.
final homeAnnouncementProvider =
    FutureProvider.autoDispose<ActiveAnnouncement?>((ref) {
      return ref.watch(announcementRepositoryProvider).fetchActive();
    });
