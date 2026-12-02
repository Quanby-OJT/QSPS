import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/app_version/data/app_version_repository.dart';
import 'package:mobile/features/app_version/data/min_version.dart';
import 'package:mobile/features/app_version/presentation/providers/version_gate_provider.dart';
import 'package:mobile/features/app_version/presentation/screens/update_required_screen.dart';

const _playUrl = 'https://play.google.com/store/apps/details?id=x';

class _FakeRepository implements AppVersionRepository {
  _FakeRepository(this.storeUrl);

  final String? storeUrl;
  int calls = 0;

  @override
  Future<MinVersion?> fetch() async {
    calls++;
    return MinVersion(
      android: PlatformMinimum(minBuild: 5, storeUrl: storeUrl),
    );
  }
}

Future<ProviderContainer> _outdated(
  WidgetTester tester,
  _FakeRepository repository, {
  List<Uri>? opened,
  bool opens = true,
}) async {
  final container = ProviderContainer(
    overrides: [
      appVersionRepositoryProvider.overrideWithValue(repository),
      appBuildNumberProvider.overrideWithValue(4),
      versionGatePlatformProvider.overrideWithValue(TargetPlatform.android),
      storeLauncherProvider.overrideWithValue((uri) async {
        opened?.add(uri);
        return opens;
      }),
    ],
  );
  addTearDown(container.dispose);
  await container.read(versionGateProvider.notifier).begin();

  await tester.pumpWidget(
    UncontrolledProviderScope(
      container: container,
      child: const MaterialApp(home: UpdateRequiredScreen()),
    ),
  );
  await tester.pumpAndSettle();
  return container;
}

void main() {
  testWidgets('tells the user to update and offers the store', (tester) async {
    await _outdated(tester, _FakeRepository(_playUrl));

    expect(find.text('Update required'), findsOneWidget);
    expect(
      find.text(
        'This version of QSPS is no longer supported. '
        'Update the app to continue.',
      ),
      findsOneWidget,
    );
    expect(find.text('Update now'), findsOneWidget);
  });

  testWidgets('the update button opens the store link', (tester) async {
    final opened = <Uri>[];
    await _outdated(tester, _FakeRepository(_playUrl), opened: opened);

    await tester.tap(find.text('Update now'));
    await tester.pumpAndSettle();

    expect(opened, [Uri.parse(_playUrl)]);
  });

  testWidgets('says so when the store cannot be opened', (tester) async {
    await _outdated(tester, _FakeRepository(_playUrl), opens: false);

    await tester.tap(find.text('Update now'));
    await tester.pumpAndSettle();

    expect(find.text('Could not open the store.'), findsOneWidget);
  });

  testWidgets('with no store link there is no button, only the advice', (
    tester,
  ) async {
    await _outdated(tester, _FakeRepository(null));

    expect(find.text('Update now'), findsNothing);
    expect(
      find.text('Open the app store on your phone and update QSPS.'),
      findsOneWidget,
    );
  });

  testWidgets('check again asks the server once more', (tester) async {
    final repository = _FakeRepository(_playUrl);
    await _outdated(tester, repository);
    expect(repository.calls, 1);

    await tester.tap(find.text('Check again'));
    await tester.pumpAndSettle();

    expect(repository.calls, 2);
  });
}
