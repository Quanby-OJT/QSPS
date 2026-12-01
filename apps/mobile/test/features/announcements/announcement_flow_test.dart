import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/announcements/data/active_announcement.dart';
import 'package:mobile/features/announcements/data/announcement_repository.dart';
import 'package:mobile/features/announcements/presentation/providers/announcement_flow_provider.dart';

class _FakeAnnouncementRepository implements AnnouncementRepository {
  _FakeAnnouncementRepository({this.announcement, this.error});

  final ActiveAnnouncement? announcement;
  final Object? error;
  int calls = 0;

  @override
  Future<ActiveAnnouncement?> fetchActive() async {
    calls++;
    final failure = error;
    if (failure != null) throw failure;
    return announcement;
  }
}

final _announcement = ActiveAnnouncement(
  id: 3,
  title: 'Gender and Development Month',
  mediaType: 'image',
  mediaPath: '/announcements/3/media',
  updatedAt: DateTime.utc(2026, 12, 1),
);

ProviderContainer _container(_FakeAnnouncementRepository repository) {
  final container = ProviderContainer(
    overrides: [announcementRepositoryProvider.overrideWithValue(repository)],
  );
  addTearDown(container.dispose);
  return container;
}

void main() {
  test('nothing is asked until the flow begins', () {
    final repository = _FakeAnnouncementRepository();
    final container = _container(repository);

    expect(
      container.read(announcementFlowProvider).phase,
      AnnouncementPhase.idle,
    );
    expect(repository.calls, 0);
  });

  test('an active announcement makes the flow pending', () async {
    final container = _container(
      _FakeAnnouncementRepository(announcement: _announcement),
    );

    await container.read(announcementFlowProvider.notifier).begin();

    final flow = container.read(announcementFlowProvider);
    expect(flow.phase, AnnouncementPhase.pending);
    expect(flow.announcement?.id, 3);
  });

  test('no active announcement frees sign-in at once', () async {
    final container = _container(_FakeAnnouncementRepository());

    await container.read(announcementFlowProvider.notifier).begin();

    expect(
      container.read(announcementFlowProvider).phase,
      AnnouncementPhase.done,
    );
  });

  test('a failed request never blocks sign-in', () async {
    final container = _container(
      _FakeAnnouncementRepository(error: Exception('offline')),
    );

    await container.read(announcementFlowProvider.notifier).begin();

    final flow = container.read(announcementFlowProvider);
    expect(flow.phase, AnnouncementPhase.done);
    expect(flow.announcement, isNull);
  });

  test('the server is asked once per launch', () async {
    final repository = _FakeAnnouncementRepository(announcement: _announcement);
    final container = _container(repository);
    final notifier = container.read(announcementFlowProvider.notifier);

    await notifier.begin();
    notifier.dismiss();
    await notifier.begin();

    expect(repository.calls, 1);
    expect(
      container.read(announcementFlowProvider).phase,
      AnnouncementPhase.done,
    );
  });

  test('continuing past the announcement frees sign-in', () async {
    final container = _container(
      _FakeAnnouncementRepository(announcement: _announcement),
    );
    final notifier = container.read(announcementFlowProvider.notifier);

    await notifier.begin();
    notifier.dismiss();

    final flow = container.read(announcementFlowProvider);
    expect(flow.phase, AnnouncementPhase.done);
    expect(flow.announcement, isNull);
  });
}
