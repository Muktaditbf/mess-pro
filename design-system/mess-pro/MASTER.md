# Mess Pro design system (master)

Read this before building any screen.

## Direction: "Aurora" frosted glass

Soft colour behind frosted panels. Quiet, Apple-style type. Floating dock and floating add button. One accent colour
that each person chooses. (Chosen by the owner on 2026-12-05 from three previews.)

- **Colour behind the glass:** three soft glows fixed to the screen (`body::before`, tokens `--mesh-1..3`).
- **Panels:** every `rounded-block`, `rounded-tile` or `rounded-sheet` that also has `bg-surface` becomes glass
  automatically (`--glass`, 22 px blur) in `globals.css`. Sheets and dialogs use thicker glass (`--glass-strong`).
  Sticky table cells and inputs stay solid. Glass is dropped for print and "reduce transparency".
- **Floating:** the dock (`app-dock.tsx`) is a pill that floats at the bottom (top on laptops); the add button is a
  round accent button with a soft glow. Section tabs are a glass pill.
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

**Accent choices:** green (default), blue, orange, mint, set by `data-accent` on `<html>`, chosen in the
Appearance menu (palette button), stored in the browser (`localStorage mp-accent`) and applied before first paint
(script in `src/app/[locale]/layout.tsx`). Light values keep white text at 4.5:1 or more; dark values use dark text on
the accent. `tests/e2e/polish.spec.ts` checks every accent in both themes.

## Type
Inter for English, Hind Siliguri for Bangla, as one font stack (`--font-sans`): the browser takes Latin letters from
Inter and Bangla letters from Hind Siliguri. Numbers use `tabular-nums`. Bangla never gets letter-spacing
(`:lang(bn) * { letter-spacing: 0 }`). Bangla digits stay in Bangla mode.

## Rules
- Touch targets 44 px or more; visible `:focus-visible` rings; respect `prefers-reduced-motion`.
- Keep blur off long tables (cheap Android phones): blur panels around them, not their rows.
- Both themes are designed, not inverted. Check light and dark, English and Bangla, 360 px phone and 1440 px desktop.
- Plain words in the interface; no jargon.
