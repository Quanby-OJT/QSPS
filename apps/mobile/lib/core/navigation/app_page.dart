import 'package:flutter/cupertino.dart';
import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/theme/app_styles.dart';

/// The page every route uses, so screens open and close the same way.
///
/// ```dart
/// GoRoute(
///   path: AppRoutes.help,
///   pageBuilder: (context, state) => appPage(state, const HelpScreen()),
/// )
/// ```
///
/// The page keeps go_router's key and names it after the route path, like
/// go_router's own pages, so analytics and crash breadcrumbs are unchanged.
Page<void> appPage(
  GoRouterState state,
  Widget child, {
  bool fullscreenDialog = false,
}) {
  return AppPage<void>(
    key: state.pageKey,
    name: state.name ?? state.path,
    arguments: <String, String>{
      ...state.pathParameters,
      ...state.uri.queryParameters,
    },
    restorationId: state.pageKey.value,
    fullscreenDialog: fullscreenDialog,
    child: child,
  );
}

/// Turns a plain `builder` into a `pageBuilder` that uses [appPage], for
/// routes whose screen is picked inside a block:
///
/// ```dart
/// GoRoute(
///   path: AppRoutes.pay,
///   pageBuilder: appPageBuilder((context, state) => PaymentScreen(...)),
/// )
/// ```
GoRouterPageBuilder appPageBuilder(GoRouterWidgetBuilder builder) =>
    (context, state) => appPage(state, builder(context, state));

/// A [Page] that opens with [AppPageTransitionsBuilder].
class AppPage<T> extends Page<T> {
  const AppPage({
    required this.child,
    this.fullscreenDialog = false,
    super.key,
    super.name,
    super.arguments,
    super.restorationId,
  });

  final Widget child;
  final bool fullscreenDialog;

  @override
  Route<T> createRoute(BuildContext context) => _AppPageRoute<T>(page: this);
}

class _AppPageRoute<T> extends PageRoute<T> {
  _AppPageRoute({required AppPage<T> page}) : super(settings: page);

  AppPage<T> get _page => settings as AppPage<T>;

  @override
  bool get fullscreenDialog => _page.fullscreenDialog;

  @override
  Duration get transitionDuration => AppMotion.durationStandard;

  @override
  bool get maintainState => true;

  @override
  Color? get barrierColor => null;

  @override
  String? get barrierLabel => null;

  @override
  bool canTransitionTo(TransitionRoute<dynamic> nextRoute) =>
      nextRoute is PageRoute && !nextRoute.fullscreenDialog;

  @override
  Widget buildPage(
    BuildContext context,
    Animation<double> animation,
    Animation<double> secondaryAnimation,
  ) {
    return Semantics(
      scopesRoute: true,
      explicitChildNodes: true,
      child: _page.child,
    );
  }

  @override
  Widget buildTransitions(
    BuildContext context,
    Animation<double> animation,
    Animation<double> secondaryAnimation,
    Widget child,
  ) {
    return const AppPageTransitionsBuilder().buildTransitions<T>(
      this,
      context,
      animation,
      secondaryAnimation,
      child,
    );
  }
}

/// The app's one page transition.
///
/// - iOS: the native slide, so swipe-from-the-edge to go back keeps working.
/// - Android and the rest: a short fade with a small rise, timed by
///   [AppMotion].
/// - With "remove animations" / "reduce motion" on: iOS gets a plain fade and
///   every other platform switches instantly.
class AppPageTransitionsBuilder extends PageTransitionsBuilder {
  const AppPageTransitionsBuilder();

  static const _rise = Offset(0, 0.04);

  @override
  Widget buildTransitions<T>(
    PageRoute<T> route,
    BuildContext context,
    Animation<double> animation,
    Animation<double> secondaryAnimation,
    Widget child,
  ) {
    final reduceMotion = MediaQuery.maybeDisableAnimationsOf(context) ?? false;
    final platform = Theme.of(context).platform;
    final isIos = platform == TargetPlatform.iOS;

    if (reduceMotion) {
      if (!isIos) return child;
      return FadeTransition(opacity: animation, child: child);
    }

    if (isIos) {
      return const CupertinoPageTransitionsBuilder().buildTransitions<T>(
        route,
        context,
        animation,
        secondaryAnimation,
        child,
      );
    }

    final curved = CurvedAnimation(
      parent: animation,
      curve: AppMotion.enterCurve,
      reverseCurve: AppMotion.transitionCurve.flipped,
    );
    return FadeTransition(
      opacity: curved,
      child: SlideTransition(
        position: Tween<Offset>(begin: _rise, end: Offset.zero).animate(curved),
        child: child,
      ),
    );
  }
}
