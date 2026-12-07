---
status: proposed
---

# Visual direction: Civic Clarity

QSPS (staff dashboard and client booking) uses a flat, high-contrast "Civic Clarity" look built on the UI-1/UI-2 tokens in `apps/web/core/styles/globals.css`, plus one new token, `--canvas`. Navy gives weight, BOQ blue is the action colour, and gold is a thin accent. A gold double rule sits under every page header. We chose it because a Bureau of Quarantine service must be readable by the widest audience on old office PCs and cheap phones, and must be easy to hold at WCAG AA.

Status is `proposed`: Sir Sean approves before the UI-3 PR merges.

## Decisions

**Colour roles.** One new token (`--canvas`). No other new values. Components use semantic tokens only and never hardcode a colour, as the UI-2 comment already requires.

| Role                                            | Token                                                                                                                                    |
| ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| App page background                             | `--canvas` (new): light `oklch(0.978 0.005 258.3)` (about `#F6F8FB`), dark `oklch(0.16 0.04 256)`, darker than `--card` and the sidebar. |
| Public and auth pages, dialogs                  | `--background`                                                                                                                           |
| Card, popover                                   | `--card`, `--popover`, separated from the canvas by `--border`, not by shadow                                                            |
| Text, secondary text                            | `--foreground`, `--muted-foreground`                                                                                                     |
| Table header, subtle fills                      | `--secondary`                                                                                                                            |
| Buttons, badges, checkboxes, switches, progress | `--action` with `--action-foreground`. In dark mode this stays the deep BOQ blue with white text.                                        |
| Links, text accents                             | `--primary`. In dark mode it stays the lighter blue so links read on dark.                                                               |
| Sidebar                                         | `--sidebar` (navy) with `--sidebar-foreground`. The active item uses `--sidebar-accent` plus a 3 px `--gold` bar.                        |
| Focus                                           | `--ring`. `--sidebar-ring` is already gold.                                                                                              |
| Status                                          | `--success`, `--warning`, `--destructive`, always with a text label or icon, never colour alone                                          |

`--canvas` contrast, checked with a WCAG luminance script: text 14.6:1 (light) and 17.8:1 (dark), muted text 6.5:1 and 9.9:1, links 6.5:1 and 5.9:1. All pass AA 4.5:1. Card against canvas is only 1.06:1 (light) and 1.24:1 (dark), and the sidebar against canvas is 1.08:1 in dark, so both edges depend on `--border` and `--sidebar-border`.

**Gold is an accent, never text on a light surface.** `--gold` is allowed as a fill (rules, bars, the active-nav marker, the `gold` button with `--gold-foreground` text) and as text or icon only on a `--navy` or `--sidebar` surface. It fails 4.5:1 on white, so `text-gold` on `--background`, `--canvas` or `--card` is not allowed.

**Gold double rule.** Under each page header (PageHeader, UI-4): two full-width `bg-gold` rules, 3 px then 1 px with a 2 px gap. It replaces the short `h-1 w-10` bar above titles. The footer keeps its single 3 px rule. The exact sizes are provisional: they are checked on the real pages in the UI-4 PR first, and this ADR is updated if they change or the rule is dropped.

**Fonts and scale.** Unchanged from UI-2: Public Sans, Geist Mono for reference numbers with tabular figures, and the existing type scale.

**Radius.** Set `--radius` to `0.5rem`. Controls use `rounded-md` (6 px), cards `rounded-lg` (8 px), dialogs `rounded-xl` (12 px).

**Shadows.** No shadow on cards, tables or sidebar. Popovers, dropdowns and dialogs only may use Tailwind `shadow-md`.

**Density.** Staff screens are compact (36 px table rows, `text-sm`). Client booking is roomy (`text-base`, 44 px touch targets under `sm`, as in UI-2).

**Components.** Sidebar is solid navy. Tables have hairline row dividers, a `--secondary` sticky header and no zebra. Cards are bordered and flat.

## Considered options

- **Modern Bureau** (soft layered shadows, gradients, 14 px radius, floating sidebar). Rejected: heavier on low-end devices, ages faster, and elevation shadows work against the flat dark-mode contrast.
- **Official Ledger** (square corners, full grid lines, serif titles). Rejected: reads as dated for client booking and is weakest on mobile touch comfort. Only its gold double rule was kept.
- **Page on `--background` or `--muted`** instead of a new token. Rejected: `--background` gives no separation from white cards, and `--muted` is lighter than `--card` in dark mode.

## Consequences

- UI-3 adds one token (`--canvas`, with `--color-canvas` in `@theme inline`) and changes one value (`--radius`). Existing `h-1 w-10` gold bars are replaced by the double rule as pages are touched.
- `--canvas` applies to the app shell only. Public pages, auth pages and dialogs stay on `--background`.
- Every `text-gold` must sit on navy. Check this in review, and ideally with a lint rule, because it is easy to break.
- The double rule may change after the UI-4 check.
