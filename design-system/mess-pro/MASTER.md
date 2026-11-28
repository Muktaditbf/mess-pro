# Mess Pro design system (master)

Read this before building any screen. If `design-system/mess-pro/pages/<page>.md` exists, its rules override this file for that page.

Origin: generated with ui-ux-pro-max (2026-11-21; it suggested a generic blue "flat" SaaS look with Varela Round), then **replaced by the "hisab khata" direction below**, which wins wherever they differ. What we kept from the generated system: flat surfaces, low-cost effects, 150–250 ms transitions, SVG icons only, its accessibility checklist.

## Direction: "the hisab khata, reimagined"
Calm, warm, quick, trustworthy. One-thumb use on a cheap Android phone. No sidebar, no grid of identical cards.

- **The bold element:** two meal tiles on Today. Breakfast = turmeric (morning), dinner = night indigo. Everything else stays quiet.
- **Khata ruling** (faint horizontal rules + thin red margin line): only on the printable statement and the "show the math" page.
- **One celebratory moment:** the round "হিসাব বন্ধ / Closed" stamp when a month is closed.

## Color tokens
Defined once in `src/app/globals.css` as CSS variables (OKLCH equivalents of these hex values) and mapped to Tailwind via `@theme`. Components use token names only, never raw hex.

| Token | Light | Dark | Use |
|---|---|---|---|
| `paper` | `#F6F7FB` | `#11142A` | app background |
| `surface` | `#FFFFFF` | `#1A1E3B` | sheets, tiles, raised areas |
| `ink` | `#1F2A5A` | `#EEF0FA` | primary text, brand |
| `ink-muted` | `#5A6285` | `#A4AACB` | secondary text |
| `line` | `#E3E6F0` | `#2B3058` | dividers, borders |
| `turmeric` | `#E8A317` | `#F0B43A` | breakfast tile, highlight fills |
| `on-turmeric` | `#1F2A5A` | `#11142A` | text on turmeric |
| `night` | `#26306E` | `#323C8A` | dinner tile, primary buttons |
| `on-night` | `#FFFFFF` | `#EEF0FA` | text on night |
| `leaf` | `#1E7F55` | `#4CC38A` | positive balance, success |
| `chili` | `#C2362C` | `#F06B5F` | negative balance, destructive, errors |
| `margin-red` | `#E06A6A` at 50% | `#E06A6A` at 35% | khata margin line only |

Measured contrast (WCAG): every text pair above is ≥ 4.6:1 (lowest: light `leaf` on `paper` 4.65). Rules that follow from the numbers:
- **Turmeric is a fill only.** Never use it as text or icon color on `paper`/`surface` (2.0:1).
- In dark mode the `night` dinner tile is close to `paper` (1.9:1). Give it a subtle lighter inner border (`color-mix(in oklch, var(--night), white 18%)`) so its edge reads.
- Meaning is never carried by color alone: balances show sign + word ("+৳500 gets back", "−৳320 owes"); toggles show On/Off text + icon.

## Typography
- **Anek Bangla** (static 600 and 700): headings and big numbers. (The variable font with the `wdth` axis was dropped in phase 9: its Bengali file was 438 KB and pushed mobile LCP to 6 s.)
- **Hind Siliguri** (400/500/600): body and UI text.
- Both cover Bengali and Latin. Load with `next/font/google`, subsets `bengali` + `latin`, `display: swap`.
- Scale (px): 13 caption, 16 body, 20 title, 28 heading, 40 display (money hero). Body line-height 1.5 (1.6 when the locale is Bangla).
- Money in tables: `font-variant-numeric: tabular-nums`; check alignment in screenshots.
- Sentence case everywhere. No all-caps labels, no tracked-out eyebrow labels, no middle-dot meta strings.

## Shape and depth
- Radius by hierarchy: meal tiles 28, sheets 24, raised blocks 20, buttons/inputs 14, chips full.
- Default content = grouped lists on `paper` with `line` dividers. Raised `surface` only for distinct objects (meal tiles, balance figure, sheets, dock).
- One shadow level, tinted with ink: `0 1px 2px oklch(from var(--ink) l c h / 0.06), 0 8px 24px oklch(from var(--ink) l c h / 0.08)`. No gradient washes. Blur only on the floating dock.

## Layout and navigation
- Phones: floating bottom dock (pill, safe-area aware, translucent `surface` + backdrop blur): Today, Meals, [+ Add], Money, Mess. Add opens a bottom sheet (shadcn Drawer). Forms are bottom sheets.
- ≥ 1024px: same dock at top center; content max 1120px, two columns where useful; forms in centered dialogs; ⌘K/Ctrl+K command palette.
- Side padding 16px on phones, 24px tablet, 32px desktop. Spacing scale 4/8/12/16/24/32/48/64.
- Touch targets ≥ 44×44 with ≥ 8px gaps. Main actions within two taps of Today.

## Motion
- Durations: 120 ms press, 200 ms state change, 280 ms sheet open, exits ~30% faster than entries. Easing `cubic-bezier(0.2, 0.8, 0.2, 1)`.
- Meal tile toggle: scale 0.97 on press, settle back; state fill cross-fades. `navigator.vibrate(10)` where supported.
- Page changes: View Transitions cross-fade. Month close: one stamp animation.
- Everything decorative is disabled under `prefers-reduced-motion`.

## Copy
Plain, short, active, sentence case. Buttons name the action ("Add bazar", "Approve", "Close November"); toasts reuse the same words ("Bazar added"). Errors say what happened and how to fix it. Empty states say what to do next.

## Pre-delivery checklist (from ui-ux-pro-max, every screen)
- [ ] Lucide SVG icons only, consistent stroke; no emoji as icons
- [ ] Contrast ≥ 4.5:1 text, ≥ 3:1 large text/icons, both themes
- [ ] Visible focus rings; every input labelled; icon-only buttons have `aria-label`
- [ ] Touch targets ≥ 44px; no hover-only interactions
- [ ] `prefers-reduced-motion` respected
- [ ] No horizontal scroll at 360px; checked at 360, 768, 1024, 1440
- [ ] Skeletons match content; CLS < 0.1
- [ ] Bangla and English both checked (Bangla text is longer and taller)
