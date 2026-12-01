import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/announcements/data/active_announcement.dart';

void main() {
  group('ActiveAnnouncement.fromJson', () {
    test('reads an image announcement from the API', () {
      final announcement = ActiveAnnouncement.fromJson({
        'id': 3,
        'title': 'Gender and Development Month',
        'mediaType': 'image',
        'mediaPath': '/announcements/3/media',
        'updatedAt': '2026-12-01T05:21:00.000Z',
      });

      expect(announcement.id, 3);
      expect(announcement.title, 'Gender and Development Month');
      expect(announcement.isVideo, isFalse);
      expect(announcement.mediaPath, '/announcements/3/media');
      expect(announcement.updatedAt.toUtc(), DateTime.utc(2026, 12, 1, 5, 21));
    });

    test('a video announcement is told apart by its media type', () {
      final announcement = ActiveAnnouncement.fromJson({
        'id': 4,
        'title': 'Video',
        'mediaType': 'video',
        'mediaPath': '/announcements/4/media',
        'updatedAt': '2026-12-01T05:21:00.000Z',
      });

      expect(announcement.isVideo, isTrue);
    });

    test('a missing or broken date does not crash', () {
      final announcement = ActiveAnnouncement.fromJson({
        'id': 5,
        'title': 'No date',
        'mediaType': 'image',
        'mediaPath': '/announcements/5/media',
        'updatedAt': 'not a date',
      });

      expect(announcement.updatedAt.millisecondsSinceEpoch, 0);
    });
  });

  group('ActiveAnnouncement.mediaUrl', () {
    final updatedAt = DateTime.utc(2026, 12, 1);
    final stamp = updatedAt.millisecondsSinceEpoch;

    ActiveAnnouncement withPath(String path) => ActiveAnnouncement(
      id: 1,
      title: 'T',
      mediaType: 'image',
      mediaPath: path,
      updatedAt: updatedAt,
    );

    test('joins the versioned base and the path', () {
      expect(
        withPath('/announcements/1/media').mediaUrl('http://host/api/v1'),
        'http://host/api/v1/announcements/1/media?v=$stamp',
      );
    });

    test('adds the missing slash', () {
      expect(
        withPath('announcements/1/media').mediaUrl('http://host/api/v1'),
        'http://host/api/v1/announcements/1/media?v=$stamp',
      );
    });
  });
}
