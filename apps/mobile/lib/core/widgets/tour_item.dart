import 'package:flutter/widgets.dart';

/// Left over from the template's feature tour, which the app no longer runs:
/// the bottom navigation and the Home quick actions now explain themselves.
///
/// It shows [child] unchanged. It stays only so screens that still wrap a
/// widget in it keep building; new code must not use it, and remaining uses
/// should be removed when those screens are next edited.
class TourItem extends StatelessWidget {
  const TourItem({
    super.key,
    required this.tabIndex,
    required this.order,
    required this.title,
    required this.description,
    required this.child,
  });

  final int? tabIndex;
  final double order;
  final String title;
  final String description;
  final Widget child;

  @override
  Widget build(BuildContext context) => child;
}
