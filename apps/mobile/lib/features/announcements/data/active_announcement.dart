/// The Gender and Development announcement to show before sign-in (AUTH-4),
/// as `GET /announcements/active` returns it.
class ActiveAnnouncement {
  const ActiveAnnouncement({
    required this.id,
    required this.title,
    required this.mediaType,
    required this.mediaPath,
    required this.updatedAt,
  });

  final int id;
  final String title;

  /// `image` or `video`.
  final String mediaType;

  /// Where the file is served, relative to the API's versioned base
  /// (`/api/v1`).
  final String mediaPath;
  final DateTime updatedAt;

  bool get isVideo => mediaType == 'video';

  factory ActiveAnnouncement.fromJson(Map<String, dynamic> json) {
    return ActiveAnnouncement(
      id: (json['id'] as num).toInt(),
      title: json['title'] as String? ?? '',
      mediaType: json['mediaType'] as String? ?? 'image',
      mediaPath: json['mediaPath'] as String? ?? '',
      updatedAt:
          DateTime.tryParse(json['updatedAt'] as String? ?? '') ??
          DateTime.fromMillisecondsSinceEpoch(0),
    );
  }

  /// The address of the file, given the API's versioned base address.
  ///
  /// The last-change time rides along so an edited announcement is fetched
  /// again instead of coming from the file cache.
  String mediaUrl(String versionedBase) {
    final path = mediaPath.startsWith('/') ? mediaPath : '/$mediaPath';
    return '$versionedBase$path?v=${updatedAt.millisecondsSinceEpoch}';
  }
}
