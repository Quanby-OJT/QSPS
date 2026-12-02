import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/app_version/data/app_version_repository.dart';
import 'package:mobile/features/app_version/data/min_version.dart';
import 'package:mobile/features/app_version/presentation/providers/version_gate_provider.dart';

const _playUrl = 'https://play.google.com/store/apps/details?id=x';

MinVersion _minimum({int android = 5, int ios = 9}) => MinVersion(
  android: PlatformMinimum(minBuild: android, storeUrl: _playUrl),
  ios: PlatformMinimum(minBuild: ios),
);

class FakeAppVersionRepository implements AppVersionRepository {
  FakeAppVersionRepository({this.answer, this.error});

  MinVersion? answer;
  final Object? error;
  int calls = 0;

  @override
  Future<MinVersion?> fetch() async {
    calls++;
    final failure = error;
    if (failure != null) throw failure;
    return answer;
  }
}

ProviderContainer _container(
  FakeAppVersionRepository repository, {
  int build = 1,
  TargetPlatform platform = TargetPlatform.android,
}) {
  final container = ProviderContainer(
    overrides: [
      appVersionRepositoryProvider.overrideWithValue(repository),
      appBuildNumberProvider.overrideWithValue(build),
      versionGatePlatformProvider.overrideWithValue(platform),
    ],
  );
  addTearDown(container.dispose);
  return container;
}

void main() {
  test('nothing is asked until the check begins', () {
    final repository = FakeAppVersionRepository(answer: _minimum());
    final container = _container(repository);

    expect(container.read(versionGateProvider).phase, VersionPhase.idle);
    expect(repository.calls, 0);
  });

  test('a build older than the oldest allowed must update', () async {
    final container = _container(
      FakeAppVersionRepository(answer: _minimum(android: 5)),
      build: 4,
    );

    await container.read(versionGateProvider.notifier).begin();

    final gate = container.read(versionGateProvider);
    expect(gate.phase, VersionPhase.outdated);
    expect(gate.storeUrl, _playUrl);
  });

  test('the oldest allowed build and newer ones may open', () async {
    for (final build in [5, 6, 100]) {
      final container = _container(
        FakeAppVersionRepository(answer: _minimum(android: 5)),
        build: build,
      );

      await container.read(versionGateProvider.notifier).begin();

      expect(container.read(versionGateProvider).phase, VersionPhase.done);
    }
  });

  test('an iPhone follows the iOS number, not the Android one', () async {
    final container = _container(
      FakeAppVersionRepository(answer: _minimum(android: 1, ios: 9)),
      build: 4,
      platform: TargetPlatform.iOS,
    );

    await container.read(versionGateProvider.notifier).begin();

    expect(container.read(versionGateProvider).phase, VersionPhase.outdated);
  });

  test('a store with no link still tells the user to update', () async {
    final container = _container(
      FakeAppVersionRepository(answer: _minimum(ios: 9)),
      build: 4,
      platform: TargetPlatform.iOS,
    );

    await container.read(versionGateProvider.notifier).begin();

    final gate = container.read(versionGateProvider);
    expect(gate.phase, VersionPhase.outdated);
    expect(gate.storeUrl, isNull);
  });

  test('a failed request never locks the user out', () async {
    final container = _container(
      FakeAppVersionRepository(error: Exception('offline')),
      build: 1,
    );

    await container.read(versionGateProvider.notifier).begin();

    expect(container.read(versionGateProvider).phase, VersionPhase.done);
  });

  test('an empty answer lets the user in', () async {
    final container = _container(FakeAppVersionRepository());

    await container.read(versionGateProvider.notifier).begin();

    expect(container.read(versionGateProvider).phase, VersionPhase.done);
  });

  test('a platform with no rule lets the user in', () async {
    final container = _container(
      FakeAppVersionRepository(answer: _minimum(android: 99)),
      platform: TargetPlatform.windows,
    );

    await container.read(versionGateProvider.notifier).begin();

    expect(container.read(versionGateProvider).phase, VersionPhase.done);
  });

  test('the check runs once per launch', () async {
    final repository = FakeAppVersionRepository(answer: _minimum());
    final container = _container(repository, build: 4);
    final notifier = container.read(versionGateProvider.notifier);

    await notifier.begin();
    await notifier.begin();

    expect(repository.calls, 1);
  });

  test('checking again lets in a build BOQ has since allowed', () async {
    final repository = FakeAppVersionRepository(answer: _minimum(android: 5));
    final container = _container(repository, build: 4);
    final notifier = container.read(versionGateProvider.notifier);

    await notifier.begin();
    expect(container.read(versionGateProvider).phase, VersionPhase.outdated);

    repository.answer = _minimum(android: 4);
    await notifier.recheck();

    expect(container.read(versionGateProvider).phase, VersionPhase.done);
    expect(repository.calls, 2);
  });
}
