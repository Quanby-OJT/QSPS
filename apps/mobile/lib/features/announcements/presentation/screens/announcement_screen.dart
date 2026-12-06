import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/features/announcements/data/active_announcement.dart';
import 'package:mobile/features/announcements/presentation/providers/announcement_flow_provider.dart';
import 'package:mobile/shared/widgets/app_button.dart';
import 'package:video_player/video_player.dart';
import 'package:mobile/core/theme/app_colors.dart';
import 'package:mobile/shared/widgets/app_states.dart';
import 'package:mobile/shared/widgets/brand_logo.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/shared/widgets/app_text.dart';

/// The Gender and Development announcement, shown before sign-in (MOB-1,
/// AUTH-4) when the app is opened signed out and an announcement is active.
///
/// An image is shown as it is; a video plays on a loop and a tap pauses it.
/// Continue always works, so a slow or broken file never blocks sign-in.
class AnnouncementScreen extends ConsumerStatefulWidget {
  const AnnouncementScreen({super.key});

  @override
  ConsumerState<AnnouncementScreen> createState() => _AnnouncementScreenState();
}

class _AnnouncementScreenState extends ConsumerState<AnnouncementScreen> {
  VideoPlayerController? _video;
  bool _videoFailed = false;

  @override
  void initState() {
    super.initState();
    final announcement = ref.read(announcementFlowProvider).announcement;
    if (announcement != null && announcement.isVideo) {
      _startVideo(announcement);
    }
  }

  Future<void> _startVideo(ActiveAnnouncement announcement) async {
    final controller = VideoPlayerController.networkUrl(
      Uri.parse(announcement.mediaUrl(ApiConstants.versionedUrl)),
    );
    _video = controller;
    try {
      await controller.initialize();
      await controller.setLooping(true);
      await controller.play();
      if (mounted) setState(() {});
    } catch (_) {
      if (mounted) setState(() => _videoFailed = true);
    }
  }

  @override
  void dispose() {
    _video?.dispose();
    super.dispose();
  }

  Widget _mediaProblem(ThemeData theme) {
    return Padding(
      padding: const EdgeInsets.all(24),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(
            Icons.broken_image_outlined,
            size: 48,
            color: theme.colorScheme.onSurfaceVariant,
          ),
          const SizedBox(height: 8),
          AppText(
            AppString.thisAnnouncementCouldNotBeLoaded,
            style: theme.textTheme.bodyMedium?.copyWith(
              color: theme.colorScheme.onSurfaceVariant,
            ),
            textAlign: TextAlign.center,
          ),
        ],
      ),
    );
  }

  Widget _buildVideo(ThemeData theme) {
    final video = _video;
    if (_videoFailed) return _mediaProblem(theme);
    if (video == null || !video.value.isInitialized) {
      return const _MediaSkeleton();
    }

    return GestureDetector(
      onTap: () => video.value.isPlaying ? video.pause() : video.play(),
      child: ValueListenableBuilder<VideoPlayerValue>(
        valueListenable: video,
        builder: (context, value, _) {
          return Stack(
            alignment: Alignment.center,
            children: [
              AspectRatio(
                aspectRatio: value.aspectRatio,
                child: VideoPlayer(video),
              ),
              if (!value.isPlaying)
                Icon(
                  Icons.play_circle_outline,
                  size: 72,
                  color: AppColors.of(context).onCamera,
                ),
            ],
          );
        },
      ),
    );
  }

  Widget _buildImage(ThemeData theme, ActiveAnnouncement announcement) {
    return Image.network(
      announcement.mediaUrl(ApiConstants.versionedUrl),
      fit: BoxFit.contain,
      loadingBuilder: (context, child, progress) {
        if (progress == null) return child;
        return const _MediaSkeleton();
      },
      errorBuilder: (context, error, stackTrace) => _mediaProblem(theme),
    );
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final announcement = ref.watch(announcementFlowProvider).announcement;

    return Scaffold(
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(24, 24, 24, 16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              if (announcement != null) ...[
                const Center(child: BrandLogo(size: 48)),
                const SizedBox(height: AppSpacing.s12),
                Text(
                  announcement.title,
                  style: theme.textTheme.headlineSmall?.copyWith(
                    fontWeight: FontWeight.w700,
                    color: theme.colorScheme.onSurface,
                    height: 1.2,
                  ),
                  textAlign: TextAlign.center,
                ),
                const SizedBox(height: 16),
                Expanded(
                  child: Center(
                    child: announcement.isVideo
                        ? _buildVideo(theme)
                        : _buildImage(theme, announcement),
                  ),
                ),
              ] else
                const Spacer(),
              const SizedBox(height: 16),
              AppButton(
                onPressed: () =>
                    ref.read(announcementFlowProvider.notifier).dismiss(),
                child: const AppText(AppString.continueText),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// The picture or video area while it loads: a placeholder of the
/// same 16:9 shape instead of a spinner.
class _MediaSkeleton extends StatelessWidget {
  const _MediaSkeleton();

  @override
  Widget build(BuildContext context) {
    return Semantics(
      label: 'Loading the announcement',
      liveRegion: true,
      child: const Center(
        child: AspectRatio(
          aspectRatio: 16 / 9,
          child: AppSkeleton(height: double.infinity),
        ),
      ),
    );
  }
}
