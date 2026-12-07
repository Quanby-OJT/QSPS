import 'package:flutter/material.dart';

import 'activity_tab.dart';
import 'book_tab.dart';
import 'docs_tab.dart';
import 'harbor.dart';
import 'home_tab.dart';
import 'me_tab.dart';

/// Lets a tab ask the shell to switch tabs (for example Home's "My documents" peek).
class ShellScope extends InheritedWidget {
  const ShellScope({super.key, required this.goTo, required super.child});
  final void Function(int index) goTo;

  static ShellScope of(BuildContext c) => c.dependOnInheritedWidgetOfExactType<ShellScope>()!;

  @override
  bool updateShouldNotify(ShellScope old) => false;
}

/// Space the floating bar needs under scrolling content.
const double kNavClearance = 108;

/// Bottom padding for tab content: the bar, its gap and the device inset, so nothing hides behind it.
double navClearance(BuildContext c) => kNavClearance + MediaQuery.paddingOf(c).bottom;

class HarborShell extends StatefulWidget {
  const HarborShell({super.key, this.initialTab = 0});
  final int initialTab;

  @override
  State<HarborShell> createState() => _HarborShellState();
}

class _HarborShellState extends State<HarborShell> {
  late int _index = widget.initialTab;

  static const _items = <(IconData, IconData, String)>[
    (Icons.home_outlined, Icons.home, 'Home'),
    (Icons.edit_calendar_outlined, Icons.edit_calendar, 'Book'),
    (Icons.receipt_long_outlined, Icons.receipt_long, 'Activity'),
    (Icons.wallet_outlined, Icons.wallet, 'Docs'),
    (Icons.person_outline, Icons.person, 'Me'),
  ];

  @override
  Widget build(BuildContext context) {
    final pages = <Widget>[const HomeTab(), const BookTab(), const ActivityTab(), const DocsTab(), const MeTab()];
    return ShellScope(
      goTo: (i) => setState(() => _index = i),
      child: Scaffold(
        extendBody: true,
        body: Stack(children: [
          Positioned.fill(
            child: AnimatedSwitcher(
              duration: const Duration(milliseconds: 160),
              switchInCurve: Curves.easeOut,
              child: KeyedSubtree(key: ValueKey(_index), child: pages[_index]),
            ),
          ),
          Positioned(
            left: 16,
            right: 16,
            bottom: 12 + MediaQuery.paddingOf(context).bottom,
            child: _FloatingNav(index: _index, items: _items, onTap: (i) => setState(() => _index = i)),
          ),
        ]),
      ),
    );
  }
}

class _FloatingNav extends StatelessWidget {
  const _FloatingNav({required this.index, required this.items, required this.onTap});
  final int index;
  final List<(IconData, IconData, String)> items;
  final ValueChanged<int> onTap;

  @override
  Widget build(BuildContext context) {
    final h = Harbor.of(context);
    return Semantics(
      container: true,
      label: 'Main navigation',
      child: Container(
        height: 68,
        decoration: BoxDecoration(
          color: h.surface,
          borderRadius: BorderRadius.circular(24),
          border: Border.all(color: h.line),
          // The one soft neutral shadow: the bar floats over content.
          boxShadow: const [BoxShadow(color: Color(0x1F000000), blurRadius: 24, offset: Offset(0, 8))],
        ),
        child: Row(children: [
          for (var i = 0; i < items.length; i++)
            Expanded(child: _NavItem(icon: i == index ? items[i].$2 : items[i].$1, label: items[i].$3, selected: i == index, raised: i == 1, onTap: () => onTap(i))),
        ]),
      ),
    );
  }
}

class _NavItem extends StatelessWidget {
  const _NavItem({required this.icon, required this.label, required this.selected, required this.raised, required this.onTap});
  final IconData icon;
  final String label;
  final bool selected, raised;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final h = Harbor.of(context);
    final color = selected ? h.link : h.text3;
    return Semantics(
      button: true,
      selected: selected,
      label: label,
      excludeSemantics: true,
      child: InkWell(
        borderRadius: BorderRadius.circular(20),
        onTap: onTap,
        child: Stack(clipBehavior: Clip.none, alignment: Alignment.center, children: [
          if (raised)
            Positioned(
              top: -16,
              child: Container(
                width: 52,
                height: 52,
                decoration: BoxDecoration(color: h.action, borderRadius: BorderRadius.circular(18), border: Border.all(color: h.bg, width: 4)),
                child: const Icon(Icons.add, color: Colors.white, size: 28),
              ),
            ),
          Padding(
            padding: const EdgeInsets.only(top: 8),
            child: Column(mainAxisSize: MainAxisSize.min, children: [
              if (!raised)
                AnimatedContainer(
                  duration: const Duration(milliseconds: 160),
                  curve: Curves.easeOut,
                  width: 48,
                  height: 32,
                  decoration: BoxDecoration(color: selected ? h.sunken : Colors.transparent, borderRadius: BorderRadius.circular(16)),
                  child: Icon(icon, size: 24, color: color),
                )
              else
                const SizedBox(height: 32),
              const SizedBox(height: 4),
              Text(label, style: TextStyle(fontFamily: 'IBMPlexSans', fontSize: 12, height: 1.2, fontWeight: selected ? FontWeight.w500 : FontWeight.w400, color: color)),
            ]),
          ),
        ]),
      ),
    );
  }
}
