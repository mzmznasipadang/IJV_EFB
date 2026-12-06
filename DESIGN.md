---
name: IJV EFB
description: Electronic Flight Bag for Indonesia Journey Virtual. A calm, Airbus Mission+-inspired operations UI: indigo route banner, slate panels, mono flight data.
colors:
  background: "#eef0f4"
  foreground: "#13274b"
  card: "#ffffff"
  toolbar: "#f6f8fb"
  muted: "#f4f6f9"
  muted-foreground: "#526279"
  border: "#dfe4ec"
  input: "#76859c"
  primary: "#09295f"
  accent: "#edf2fb"
  ring: "#2d5ba5"
  route: "#214575"
  route-banner: "#4155a6"
  route-footer: "#33458f"
  route-rule: "#899ae0"
  data-accent: "#16376e"
  dock-active: "#ffa824"
  briefing-surface: "#f2f5fc"
  briefing-outline: "#cbd6ee"
  briefing-ink: "#27386b"
  status-success: "#177245"
  status-success-bg: "#dcf5e5"
  status-warning: "#7a4f00"
  status-warning-bg: "#fff0cc"
  status-danger: "#a21f36"
  status-danger-bg: "#fbe3e7"
  status-info: "#1f4f9a"
  status-info-bg: "#e1ebfa"
  metar-vfr: "#16753c"
  metar-mvfr: "#265ba8"
  metar-ifr: "#a32837"
  metar-lifr: "#723c87"
typography:
  page-title:
    fontFamily: "Inter Variable, Inter, system-ui, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: "-0.025em"
  section-title:
    fontFamily: "Inter Variable, Inter, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 600
    letterSpacing: "-0.025em"
  body:
    fontFamily: "Inter Variable, Inter, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.625
  label:
    fontFamily: "Inter Variable, Inter, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 600
    letterSpacing: "0.025em"
  data:
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace"
    fontSize: "1rem"
    fontWeight: 600
rounded:
  sm: "4px"
  md: "6px"
  full: "9999px"
spacing:
  xs: "8px"
  sm: "12px"
  md: "16px"
  lg: "24px"
components:
  panel:
    backgroundColor: "{colors.card}"
    textColor: "{colors.foreground}"
    rounded: "{rounded.sm}"
  briefing-tile:
    backgroundColor: "{colors.briefing-surface}"
    textColor: "{colors.briefing-ink}"
    rounded: "{rounded.sm}"
    padding: "12px"
    height: "112px"
  route-banner:
    backgroundColor: "{colors.route-banner}"
    textColor: "#ffffff"
    rounded: "{rounded.sm}"
---

# Design System: IJV EFB

## Overview

**Creative North Star: "The Cockpit Briefing Card"**

A flight-deck briefing sheet rendered as an app: quiet slate panels, one confident indigo route banner, and monospaced flight data that is always the loudest thing on a card. Mode is **Operate**: a pilot on a tablet or desktop, often at night, scanning a dispatch before departure. Scanability, consistency and big touch targets outrank expression. Personality lives in details (route progress bar, amber active-dock marker, METAR category colours), never in decoration.

The look is modelled on Airbus Mission+ and the SIA Virtual "bluedot" EFB: flat tonal layering with a single soft ambient shadow, tight 4px corners, hairline borders, and an indigo/navy palette that works equally in light and dark.

**Key Characteristics:**
- One indigo hero per screen (route banner or page banner); everything else is slate/white panels.
- Data is mono + tabular-nums; labels are small uppercase Inter.
- Status is always colour **and** word/icon, never colour alone.
- Light and dark are first-class: use semantic tokens, never raw hex in components (exceptions below).

## Colors

Navy-ink on cool grey in light; blue-grey slate with pastel ink in dark. Tokens live in `ui/src/index.css` (`:root` and `:root.dark`) and are mapped to Tailwind in `@theme inline` (e.g. `bg-card`, `text-muted-foreground`, `bg-status-success-bg`).

### Surfaces and ink (light / dark)
| Role | Token | Light | Dark |
|---|---|---|---|
| Page | `--background` | `#eef0f4` | `#111824` |
| Surface (panel/card) | `--card` | `#fff` | `#1d2939` |
| Elevated (popover, menus) | `--popover` | `#fff` | `#223044` |
| Section bar / toolbar | `--toolbar` | `#f6f8fb` | `#243246` |
| Inset / code well | `--muted` | `#f4f6f9` | `#172232` |
| Hover / selected | `--accent` | `#edf2fb` | `#344962` |
| Ink | `--foreground` | `#13274b` | `#e4edf9` |
| Muted ink | `--muted-foreground` | `#526279` | `#aebdd3` |
| Border | `--border` | `#dfe4ec` | `#3c4c65` |
| Input border | `--input` | `#76859c` | `#62758f` |
| Focus ring | `--ring` | `#2d5ba5` | `#94b9ff` |
| Data ink (reports) | `--data-accent` | `#16376e` | `#c3daff` |

### Accent / route
- **Primary** `--primary` (#09295f light, #a6c6ff dark): primary buttons, active tabs, toolbar glyphs.
- **Route indigo** `#4155a6` (rule `#899ae0`, footer `#33458f`): `.route-banner` only. Text on it is white / `--route-muted` `#e4eaff`.
- **Page banner gradient** `linear-gradient(110deg, #09275e, #284b87)`: `.page-banner`, white text.
- **Dock active** `--dock-active` amber `#ffa824` (dark `#ffb44e`) with ink `#15213d`: the single "you are here" marker in the sidebar.
- **Home red** `--home-red` `#b01c27` (dark `#ffacb9`): callsign chip and footer disclaimer only.

### Briefing card surface (`--briefing-*`, light / dark)
`surface #f2f5fc / #29364e`, `hover #e4ebfb / #354565`, `outline #cbd6ee / #4a5b7c`, `ink #27386b / #e6edff`. Used by `.briefing-tile`, `.briefing-card`, and the `Tile` component. Defined on `:root` as well as `.briefing`, so tiles work on any page.

### Status (semantic; light / dark)
| Status | Text/icon `--status-*` | Fill `--status-*-bg` | Use |
|---|---|---|---|
| success | `#177245` / `#73d6a0` | `#dcf5e5` / `#203b30` | OK, online, done, read |
| warning | `#7a4f00` / `#ffcf75` | `#fff0cc` / `#45381a` | Attention, stale, expiring |
| danger | `#a21f36` / `#ffacb9` | `#fbe3e7` / `#4a2630` | Error, offline, priority |
| info | `#1f4f9a` / `#a6c6ff` | `#e1ebfa` / `#233a5c` | Neutral notice, hint |

Tailwind: `text-status-success`, `bg-status-success-bg`, `border-status-success/40`, etc. `--destructive` (`#a21f36` / `#ffacb9`) remains the destructive-action colour for buttons and `Alert variant="destructive"`; `--online` / `--offline` remain the connection glyph colours.

**Read state.** A NOTAM marked read uses the pastel green fill `--read-bg` (`#dcf5e5` light, `#203b30` dark; `bg-read-bg`) with a "Read" outline badge, and its text collapses behind a Show/Hide toggle.

### METAR flight category (same in both themes, white text)
`VFR #16753c`, `MVFR #265ba8`, `IFR #a32837`, `LIFR #723c87` (`bg-metar-vfr`, ...). Map markers use the same hues (`navlog-map-briefing.js`). Always print the category word on the chip. Unknown category: neutral `--muted` surface, no colour.

### Named Rules
**The One Indigo Rule.** Exactly one indigo hero (route banner or page banner) per screen. Do not tint panels indigo.
**The Words Beside Colour Rule.** Every status colour is paired with a label or icon; success/danger are never separated by hue alone.
**The Token Rule.** Components read semantic tokens so dark mode works. The only permitted raw hex are the route banner, page banner, weather surface gradients and METAR hues.

## Typography

**Sans:** Inter Variable, Inter, system-ui, sans-serif (`font-sans`, the body default).
**Mono:** the Tailwind `font-mono` stack, for every piece of flight data: ICAO codes, flight numbers, times, weights, METAR/NOTAM text, counts.

**Character:** a quiet workhorse sans for labels and prose, and a mono voice for anything a pilot would read back.

### Hierarchy
- **Page title** (600, `text-xl` → `sm:text-2xl`, 1.25, tracking-tight): `.page-title` inside the page banner. One `h1` per screen.
- **Section title** (600, 1rem, tracking-tight): `.section-title` / `Section` heading (`h2`).
- **Tile title** (600, 0.875rem): `.briefing-tile-head`.
- **Body** (400, 0.875rem, 1.625): `.secondary-copy` for supporting text in `--muted-foreground`; cap prose at 65–75ch.
- **Label** (600, 0.75rem, tracking-wide, uppercase, muted): field and stat labels, group headings (`.status-label`, `Stat` label).
- **Data value** (mono 600, 1rem → 1.5rem for hero counts, `tabular-nums`): `Stat` value, `.briefing-count`, `.briefing-value`, `.route-code` (up to 1.875rem).
- **Raw report** (mono, 0.8125–0.875rem, 1.625, `--data-accent`, on `--muted`): `.report`, `.ofp-document`.

### Named Rules
**The Mono-For-Data Rule.** If it comes from a dispatch, METAR or aircraft, set it in mono with `tabular-nums`. Prose and labels stay in Inter.
**The Sentence Case Rule.** Uppercase only for tiny labels (≤0.75rem) with tracking; never for headings or buttons.

## Layout

- **Workspace:** `.workspace` is centred, `min(80%, 68rem)` wide (`92%` on phones, `calc(100% - 1.5rem)` below 820px); with the sidebar, `.with-sidebar` offsets by the 16rem dock from 768px up. Top padding 4rem clears the fixed toolbar; bottom padding clears the safe area.
- **Home:** the briefing dashboard only, beside the same sidebar as every other page. There is no tile launcher: every module lives in the sidebar.
- **Rhythm:** 4px base. Gaps between panels 12px (`gap-3`) or 20px (`space-y-5`); inside panels 16px (`p-4`), 24px at `sm`. Group headings sit 16px above their grid. Do not nest panels in panels.
- **Briefing grid:** one column on phones; from 641px, main + 14rem side column (16rem from 1024px); tiles are 3-up.
- **Touch targets:** every interactive element is **≥ 44px** (`min-h-11`, `.touch-control`). Dense controls that render at 36px (`Button` default `h-9`) must add `className="min-h-11"` on touch surfaces, as `tools.jsx` does.
- **Responsive:** design phone-first at 360px; never hide data on small screens, wrap or stack it. No horizontal page scroll; wide tables scroll inside their panel.

## Elevation & Depth

Flat by default with a single soft ambient shadow; depth is mostly tonal (page → card → briefing tile).

### Shadow Vocabulary
- **Panel** (`--panel-shadow`: `0 2px 4px #10214012`; dark `0 2px 4px #070c1540`): `.panel`, toolbar chips.
- **Launcher / banner** (`--home-shadow`: `0 3px 6px #0c23401a`; dark `0 3px 6px #070c1566`): home panels, route banner, briefing cards.
- **Dock** (`--dock-shadow`: `0 3px 12px #10214026`; dark `#070c1573`): the sidebar only.
- **Focus ring**: see below. Not a shadow of depth.

### Focus
Every control shows a visible focus ring: `Button`/`Input` use `focus-visible:ring-[3px] ring-ring/50` with a `border-ring`; tiles and card actions use `outline: 2px solid var(--ring); outline-offset: 2px`; on indigo, `outline: 2px solid #fff; outline-offset: -2px`. Never `outline: none` without a replacement.

### Named Rules
**The Flat-At-Rest Rule.** Panels carry one ambient shadow. Never stack shadows or add colour glows.
**The Hover-Is-Tonal Rule.** Hover changes the fill (`--briefing-hover`, `--accent`), not elevation. Press may `scale: 0.97` (only when motion is allowed).

## Shapes

- **Panels, tiles, banners, launcher tiles:** `rounded-sm` / **4px** (`rounded-[4px]`). Hairline 1px `--border` (or `--briefing-outline`).
- **Controls** (`Button`, `Input`, `Select`): 6px (`rounded-md`). **Badges:** pill (`rounded-full`). Callsign chip: 3px.
- **Alerts** use `rounded-lg` today; for new work on EFB pages prefer a `panel`-style 4px frame if retouching.
- Progress tracks/avatars are full-round. No other pills.

## Motion
120ms colour/background/box-shadow/scale transitions on tiles, dock buttons and route actions; 180ms opacity fade when a workspace page mounts; dock slide 180ms. Everything sits inside `prefers-reduced-motion: no-preference`. No bouncing, no parallax, no animated numbers.

## Iconography
**lucide-react only**, 16px (`size-4`) inline with text and in the sidebar, 20px in page titles. Stroke default; always `aria-hidden="true"` when a text label is adjacent; icon-only buttons need `aria-label`. **No emoji anywhere**, not in copy, headings, empty states or toasts.

## Components

Import from `@/components/ui/*`. Prefer these over new class names.

### Section (`components/ui/section.jsx`)
`<Section title="Fuel" action={<Button …/>}>…</Section>`. A `.panel` with a toolbar-tinted `.section-bar` (h2 `.section-title`, optional right-aligned action) and a 16px body. The default container for every grouped block. Labelled by its heading (`aria-labelledby`).

### PageBanner (`ui/src/page-banner.jsx`)
`<PageBanner icon={Icon} title="…" detail="…">actions</PageBanner>`. Indigo-navy gradient bar, h1 with icon, optional mono detail on the right, actions wrap below 420px. Exactly one per page, at the top.

### Route banner (`.route-banner` in `dashboard.jsx`)
The dispatch hero: indigo `#4155a6`, mono route code, progress track with plane, footer `dl` of mono figures. Dashboard only; do not reuse for generic content.

### Sidebar navigation (`.module-dock` in `main.jsx`)
Mission+-style module rail on every page, Home included: fixed 16rem panel from 768px, a drawer behind the menu button on phones. Items are grouped under small uppercase headings (Flight briefing, Performance & operations, Pilot). The current page uses the amber `--dock-active` fill; modules that need a dispatch are disabled until one is loaded; unbuilt modules show a muted "Soon"; external links show an external-link icon.

### Tile (`components/ui/tile.jsx`)
`<Tile icon={Icon} title="Departure NOTAMs" value={3} meta="2 priority" tone="warning" onClick={…} />`. The `.briefing-tile` look: min-height 112px, 4px radius, head (icon + title), big mono `value`, small `meta`.
- Renders `<button>` when `onClick` is given (focusable, 44px min, disabled supported), otherwise a `<div>`.
- `tone`: `default` (briefing surface), `success`, `warning`, `danger`, `info` (status fill + ink + 40% border). Pair tone with a word in `title`/`meta`.
- METAR category tiles use `.weather-tile` with `categoryStyles`, not `tone`.

### Stat and StatGrid (`components/ui/stat.jsx`)
`<StatGrid><Stat label="Block fuel" value="6 420 kg" hint="+300 contingency" /></StatGrid>`. `StatGrid` is a `<dl>` (2 columns, 3 from `sm`); each `Stat` is a `<div>` with a small uppercase `<dt>` label and a mono tabular `<dd>` value, plus optional muted hint. Use for any label/value data instead of ad-hoc flex rows. Show `—` (em dash) for a missing value, never blank or `0`.

### Button (`components/ui/button.jsx`)
Variants `default` (primary navy), `secondary`, `outline`, `ghost`, `destructive`, `link`. Sizes `default h-9`, `sm h-8`, `lg h-10`, icons. One primary per section. Add `min-h-11` for touch surfaces. Label = verb ("Mark as read"), sentence case. Disabled = 50% opacity, no pointer events.

### Badge (`components/ui/badge.jsx`)
Pill, 12px. `destructive` for priority/errors ("Priority"), `outline` for neutral metadata (qcode, "Read"), `secondary` for counts. For status colour use `className="bg-status-success-bg text-status-success"` etc. and keep the word.

### Table (`components/ui/table.jsx`)
Dense data tables inside a `Section`/`.panel`. Header cells are the muted label style; numeric columns are mono, right-aligned, `tabular-nums`. Wrap wide tables in an `overflow-x-auto` container.

### Tabs (`.module-tabs`)
Pill-less segmented bar in a bordered 4px frame; active tab is solid `--primary`; ≥ 40px tabs inside 44px bar.

### Alert (`components/ui/alert.jsx`)
`<Alert variant="destructive"><Icon/><AlertTitle>…</AlertTitle><AlertDescription>…</AlertDescription></Alert>`. `role="alert"`. Always include a recovery hint in the description ("Check your connection and retry").

### Skeleton (`components/ui/skeleton.jsx`)
`animate-pulse` block on `--accent`. Mirror the final layout's heights.

### State patterns
- **Loading:** `<section className="panel space-y-3 p-5" aria-busy="true">` containing 1–2 `Skeleton`s sized like the content (as in `records.jsx`). No spinners for initial page loads; no text "Loading…" alone.
- **Empty:** `<p className="panel secondary-copy p-5">` with one sentence saying what is missing and the action that fills it ("No PIREPs filed yet." / "Load a dispatch to view airport NOTAMs."). No illustration, no emoji.
- **Error:** `Alert variant="destructive"` with a lucide icon, what failed, and how to recover; offer a retry `Button` (`outline`, `min-h-11`) when retry is possible. Auth/consent failure explains how to sign in again.
- **Disabled/unavailable tile:** keep it in place, flattened (`--home-tile-disabled`), state the reason in `meta`.
- **Partial data:** render what exists; use `—` for unknown figures and `Badge variant="outline"` "Not in dispatch" style notes. Never fabricate defaults.

## Do's and Don'ts

### Do:
- **Do** wrap grouped content in `Section`; use `Tile` for glanceable counts/status, `Stat` for label/value pairs.
- **Do** use semantic tokens (`bg-card`, `text-muted-foreground`, `text-status-danger`) so both themes work; check every new screen in light and dark.
- **Do** keep touch targets ≥ 44px and give every control a visible `focus-visible` state.
- **Do** set flight data in mono with `tabular-nums`; keep UTC times labelled with `Z`.
- **Do** give status a word or icon next to its colour, and meet 4.5:1 contrast (the status ink/fill pairs above are tuned for it).
- **Do** use lucide icons at 16/20/24px, `aria-hidden` beside text.

### Don't:
- **Don't** use emoji, illustrations as decoration, or gradients beyond the route/page/weather banners.
- **Don't** nest panels inside panels, or add side-stripe borders, glows or heavy shadows.
- **Don't** introduce a second accent colour, a second font, or radii other than 4px (panels), 6px (controls), full (badges).
- **Don't** hard-code hex in components when a token exists (use `bg-read-bg`, `bg-metar-*`, `bg-status-*`).
- **Don't** convey state by colour alone, or hide data on small screens.
- **Don't** use uppercase for headings or buttons.
