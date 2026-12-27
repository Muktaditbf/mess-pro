# Mess Pro design system (master)

Read this before building any screen.

## Direction: "Aurora" frosted glass

Soft colour behind frosted panels. Quiet, Apple-style type. Floating dock and floating add button. One accent colour
that each person chooses. (Chosen by the owner on 2026-12-05 from three previews.)

- **Colour behind the glass:** three soft glows fixed to the screen (`body::before`, tokens `--mesh-1..3`).
- **Panels:** every `rounded-block`, `rounded-tile` or `rounded-sheet` that also has `bg-surface` becomes glass
  automatically (`--glass`, 22 px blur) in `globals.css`. Sheets and dialogs use thicker glass (`--glass-strong`).
  Sticky table cells and inputs stay solid. Glass is dropped for print and "reduce transparency".
- **Navigation (2026-12-12, from the owner's screen recording):** one dock (`app-dock.tsx`) floats at the bottom on
  every screen size: Today, Meals, Money, Mess, Activity as icons; the current page grows into an accent pill with
  its name. The round accent + (`add-sheet.tsx`) sits beside it. Every page header (`page-header.tsx`) has search,
  the bell (`notifications-bell.tsx`, counts what waits: approvals for managers, your own waiting changes for
  members) and the avatar, which opens language, style, light/dark and accent (`appearance-menu.tsx`).
  Section tabs are a glass pill.
- **Sizes:** phone below 640 px one column; tablet (md, 768+) Today in two columns (cooking, duty, balances and
  activity on the right); laptop (lg, 1024+) the same with a wider side column. Content stays within 1120 px.
- **Meals:** tiles with an iPhone-style switch (on, half, off), not cards with pills.

## Colour tokens (`src/app/globals.css`)
Components use token names only, never raw colours.

| Token | Use |
|---|---|
| `--paper`, `--surface`, `--glass`, `--glass-strong`, `--glass-edge` | page, solid surface, frosted panels |
| `--ink`, `--ink-muted`, `--line` | text and hairlines |
| `--tone`, `--on-tone`, `--tone-soft`, `--tone-glow` | the person's accent (primary buttons, active tab, switches) |
| `--leaf`, `--chili` | money in, money owed / errors (not the accent) |
| `--turmeric`, `--sun`, `--moon` | breakfast and dinner icons, half meals |

**Styles:** Aurora (default: glow, light/dark, accent choice) and Pearl Azure (light, flat, #EAEFF6 / #FFFFFF / blue
#2563EB), set by `data-theme="pearl"` on `<html>` (`localStorage mp-theme`, applied before first paint). Pearl removes
`data-accent` while on; Aurora's accent is kept in storage. Emerald and Midnight Gold were removed on 2026-12-27.

**Accent choices:** green (default), blue, orange, mint, set by `data-accent` on `<html>`, chosen in the
Appearance menu (palette button), stored in the browser (`localStorage mp-accent`) and applied before first paint
(script in `src/app/[locale]/layout.tsx`). Light values keep white text at 4.5:1 or more; dark values use dark text on
the accent. `tests/e2e/polish.spec.ts` checks every accent in both themes.

## Type
Inter for English, Hind Siliguri for Bangla, as one font stack (`--font-sans`): the browser takes Latin letters from
Inter and Bangla letters from Hind Siliguri. Numbers use `tabular-nums`. Bangla never gets letter-spacing
(`:lang(bn) * { letter-spacing: 0 }`). Bangla digits stay in Bangla mode.

## Logo and dock (2026-12-27)
- Logo: a white plate with a green taka sign on turmeric (`src/app/icon.svg`; `scripts/make-icons.mjs` makes the PNGs).
- The dock shows icons only; the current page's icon also shows its name. Names stay in the markup for screen readers,
  and laptops show them on hover.

## Movement (2026-12-27)
- One curve, `cubic-bezier(.32,.72,0,1)`. Press 180 ms; menus 300 in, 200 out; switches, dock and folding rows 380;
  sheets 520 in, 360 out; page fade 280. Defined once at the top of the "movement" block in `globals.css`.
- Menus grow from their button. Numbers never animate. Everything is off with `prefers-reduced-motion`.
- Deleting is a 2 second hold, then an Undo message.

## Rules
- Touch targets 44 px or more; visible `:focus-visible` rings; respect `prefers-reduced-motion`.
- Keep blur off long tables (cheap Android phones): blur panels around them, not their rows.
- Both themes are designed, not inverted. Check light and dark, English and Bangla, 360 px phone and 1440 px desktop.
- Plain words in the interface; no jargon.
