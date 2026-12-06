/// Positions in the bottom navigation, as `navigationControllerProvider`
/// holds them. Scan is an action, not a tab: it opens the scanner over the
/// shell, so the selected tab never becomes [scan].
abstract final class HomeTabs {
  static const home = 0;
  static const bookings = 1;
  static const scan = 2;
  static const documents = 3;
  static const account = 4;

  /// How many destinations the bar shows.
  static const count = 5;
}
