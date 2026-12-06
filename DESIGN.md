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
  primary-foreground: "#ffffff"
  ring: "#2d5ba5"
  route: "#4155a6"
  route-footer: "#33458f"
  route-rule: "#899ae0"
  route-ink: "#ffffff"
  route-ink-muted: "#e4eaff"
  route-track: "#e4eaff4d"
  data: "#16376e"
  dock-active: "#1fa8c9"
  dock-ink: "#15213d"
  tile-surface: "#f2f5fc"
  tile-outline: "#cbd6ee"
  tile-ink: "#27386b"
  success: "#177245"
  success-bg: "#dcf5e5"
  warning: "#7a4f00"
  warning-bg: "#fff0cc"
  danger: "#a21f36"
  danger-bg: "#fbe3e7"
  info: "#1f4f9a"
  info-bg: "#e1ebfa"
  priority-badge-bg: "#a21f36"
  priority-badge-ink: "#ffffff"
  metar-vfr: "#16753c"
  metar-mvfr: "#265ba8"
  metar-ifr: "#a32837"
  metar-lifr: "#b3238a"
  metar-ink: "#ffffff"
  ijv-navy: "#003764"
  ijv-blue: "#0151a2"
  ijv-plum: "#654f61"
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
    letterSpacing: "0.06em"
  data:
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, Liberation Mono, Courier New, monospace"
    fontSize: "1rem"
    fontWeight: 600
  stat-label:
    fontFamily: "Inter Variable, Inter, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 600
    letterSpacing: "0.03em"
  caption:
    fontFamily: "Inter Variable, Inter, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 400
  button:
    fontFamily: "Inter Variable, Inter, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 600
  route-code:
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, Liberation Mono, Courier New, monospace"
    fontSize: "1.6rem"
    fontWeight: 600
  tile-value:
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, Liberation Mono, Courier New, monospace"
    fontSize: "1.5rem"
    fontWeight: 600
  report:
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, Liberation Mono, Courier New, monospace"
    fontSize: "0.8125rem"
    fontWeight: 400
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

A flight-deck briefing sheet rendered as an app: quiet slate panels, one confident indigo route banner, and monospaced flight data that is always the loudest thing on a card. Mode is **Operate**: a pilot on a tablet or desktop, often at night, scanning a dispatch before departure. Scanability, consistency and big touch targets outrank expression. Personality lives in details (route progress bar, cyan active-dock marker, METAR category colours), never in decoration.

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

### Route, dock, brand
- **Primary** `--primary` (`#09295f` / `#a6c6ff`), `--primary-foreground` (`#ffffff` / `#122440`): the one primary button, active tabs, toolbar glyphs.
- **Route card** (`.route-banner` only): `--route` `#4155a6` / `#3a4d98`; `--route-footer` `#33458f` / `#2e3e82`; `--route-rule` `#899ae0` / `#6f80c9` (border and rule above footer); `--route-foreground` = route-ink `#ffffff`; `--route-muted` = route-ink-muted `#e4eaff`; `--route-track` `#e4eaff4d` (unfilled progress, filled part is route-ink).
- **Page banner gradient** `linear-gradient(110deg, #09275e, #284b87)`: `.page-banner`, white text.
- **Dock active** `--dock-active` **cyan** `#1fa8c9` / `#5fd4ee`, text `--dock-ink` `#15213d` (both themes): the single "you are here" marker. Cyan on purpose: red, amber, yellow and green are reserved for alerts and status.
- **Data ink** `--data-accent` = data `#16376e` / `#c3daff`: mono operational text on `--muted` and card.
- **Brand** (brand moments only, never status): `--ijv-navy` `#003764` (fill behind white; not text on dark), `--ijv-blue` `#0151a2` (fill behind white or text on light; callsign chip), `--ijv-plum` `#654f61` / `#a68ca1` (footer disclaimer; dark never takes white text). The logo's red, green and yellow are not tokens and are never used for decoration.

### Briefing tile (`--briefing-*` = tile-*, light / dark)
`--briefing-surface` `#f2f5fc / #29364e`, `--briefing-outline` `#cbd6ee / #4a5b7c`, `--briefing-ink` `#27386b / #e6edff`; `hover #e4ebfb / #354565` is app-only. Used by `.briefing-tile`, `.briefing-card`, `Tile`. Defined on `:root` as well as `.briefing`.

### Status (`--status-*` = success/warning/danger/info; light / dark)
Flight-deck alert convention (EASA CS 25.1322): **danger = warnings (red), warning = cautions (amber), info = advisories**.
| Status | Text/icon `--status-*` | Fill `--status-*-bg` | Use |
|---|---|---|---|
| success | `#177245` / `#73d6a0` | `#dcf5e5` / `#203b30` | OK, online, done, read |
| warning | `#7a4f00` / `#ffcf75` | `#fff0cc` / `#45381a` | Caution, stale, expiring |
| danger | `#a21f36` / `#ffacb9` | `#fbe3e7` / `#4a2630` | Warning, error, offline |
| info | `#1f4f9a` / `#a6c6ff` | `#e1ebfa` / `#233a5c` | Advisory, hint |

Status pair = ink + fill + 1px border of the ink at 40% (`border-status-success/40`). **Priority badge:** `--priority-badge-bg` (danger `#a21f36` / danger-bg `#4a2630`) with `--priority-badge-ink` (card `#ffffff` / danger `#ffacb9`). `--destructive` stays the destructive-action colour; `--online` / `--offline` the connection glyphs.

**Read state.** A NOTAM marked read uses `--read-bg` (`#dcf5e5` / `#203b30`) with a "Read" outline badge; its text collapses behind Show/Hide.

### METAR flight category (same in both themes, text `--metar-ink` `#ffffff`)
`VFR #16753c`, `MVFR #265ba8`, `IFR #a32837`, `LIFR #b3238a` (magenta, as FAA/NWS draw it) (`bg-metar-vfr`, ...). Map markers use the same hues. Always print the category word. Unknown category: neutral `--muted` surface.

### Shadows
`--panel-shadow` = shadow-card: `0 2px 4px #10214012` / `0 2px 4px #070c1540`. `--home-shadow` = shadow-raised: `0 3px 6px #0c23401a` / `0 3px 6px #070c1566` (route card).

### Named Rules
**The One Indigo Rule.** Exactly one indigo hero (route card or page banner) per screen. Do not tint panels indigo.
**The Words Beside Colour Rule.** Every status colour is paired with a word or icon.
**The Token Rule.** Components read semantic tokens so dark mode works. Permitted raw hex: page banner and weather surface gradients only.

## Typography

**Sans:** Inter Variable, Inter, system-ui, sans-serif (`font-sans`): words. Inter is not bundled.
**Mono:** the system monospace stack, Tailwind's default `font-mono` (`ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace`), with tabular numerals: every code, time, weight and count. It renders as SF Mono on macOS and iPadOS, Consolas on Windows. Nothing is bundled.

### Type scale (from `tokens.json`)
| Style | Font | Size | Weight | Letter-spacing | Use |
|---|---|---|---|---|---|
| `page-title` | Inter | 1.5rem | 600 | -0.025em | One per screen |
| `section-title` | Inter | 1rem | 600 | | Screen and panel-bar headings |
| `body` | Inter | 0.875rem / 1.625 | 400 | | Paragraphs, alerts, descriptions |
| `label` | Inter | 0.75rem | 600 | 0.06em | Uppercase, `muted-foreground`; case applied in CSS |
| `stat-label` | Inter | 0.75rem | 600 | 0.03em | Uppercase term above a figure |
| `caption` | Inter | 0.75rem | 400 | | Airport names, tile meta, route footer text |
| `button` | Inter | 0.875rem | 600 | | Button and launcher tile labels |
| `data` | Mono | 1rem | 600 | | Callsigns, ICAO codes, times, weights; tabular |
| `route-code` | Mono | 1.6rem | 600 | | Airport codes on the route card |
| `tile-value` | Mono | 1.5rem | 600 | | The one large figure on a status tile |
| `report` | Mono | 0.8125rem | 400 | | NOTAM/METAR text as issued, capitals, `--data-accent` on `--muted` |

Do not use `muted-foreground` below 12px.

### Content rules
- Sentence case ("Mark as read"). Uppercase only for `label`, `stat-label`, the route card's "OPEN FLIGHT ›" and issued reports.
- Native operational forms: `IJV404`, `WIII`, times with Z (`1435Z`), weights with space thousands and a unit (`6 420 kg`), true minus (`−142 fpm`).
- Glyphs `›`, `→`, `−` as text. No emoji.
- Errors name the cause, then the action.

### Named Rules
**The Mono-For-Data Rule.** If it comes from a dispatch, METAR or aircraft, set it in `font-mono` with `tabular-nums`. Prose and labels stay in Inter.
**The Sentence Case Rule.** Uppercase only for the styles listed above; never for headings or buttons.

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
Mission+-style module rail on every page, Home included: fixed 16rem panel from 768px, a drawer behind the menu button on phones. Items are grouped under small uppercase headings (Flight briefing, Performance & operations, Pilot). The current page uses the cyan `--dock-active` fill with `--dock-ink` text; modules that need a dispatch are disabled until one is loaded; unbuilt modules show a muted "Coming soon"; external links show an external-link icon.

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
