IJV EFB is the interface of an electronic flight bag: flight, weather, NOTAM and pilot-record screens that are read quickly, often in a dim cockpit. It has a light and a dark theme, both defined in `tokens.json`. Build every screen from tokens, never from raw hex.

## Content fundamentals

- Write short, plain sentences in sentence case: "Mark as read", "Estimated active", "2 chances left", "Retraining flight".
- Errors name the cause, then the action: "vAMSYS could not load your logbook. Check your connection and retry."
- A feature that is not built yet stays visible, dimmed, with the words "Coming soon" under its name (Fuel Req).
- Operational data keeps its native form: callsigns and ICAO codes in capitals (`IJV404`, `WIII`), times with a Z suffix (`1435Z`), weights with a space as thousands separator and a unit (`6 420 kg`), a true minus sign for negative rates (`−142 fpm`).
- NOTAM and METAR text is shown exactly as issued, in capitals, in the `report` style.
- Uppercase belongs only to the `label` and `stat-label` styles, the route card's "OPEN FLIGHT ›" call to action, and issued reports. Never uppercase a sentence.
- No emoji. The only glyphs in the source are `›`, `→` and `−`, set as text.

## Visual foundations

- **Surfaces.** Screens sit on `background`. Panels and cards are `card` with a 1px `border`, `radius-sm` and `shadow-card`. A panel's title bar is `toolbar`, separated from the body by the same border. Wells inside a panel, such as a NOTAM report, are `muted`.
- **Text.** Body text is `foreground`. Secondary text is `muted-foreground`. Operational text in monospace is `data`. Do not use `muted-foreground` below 12px.
- **Type.** Inter (`--font-sans`) for words, B612 Mono (`--font-mono`, tabular numerals) for every code, time, weight and count. B612 was drawn for cockpit displays, so similar characters (0/O, 1/I) stay distinct at small sizes. The font files are in `fonts/` (400 and 700, OFL-1.1); Inter is not bundled and falls back to the system sans. Page title `page-title`, panel and section headings `section-title`, copy `body`, small caps-style headings `label`. Figures a pilot scans for use `data`, `route-code` or `tile-value`.
- **Brand colour.** `ijv-navy`, `ijv-blue` and `ijv-plum` are shades taken from the IJV logo, for brand moments such as headers, a welcome screen or a logo lockup. They sit beside the flight-deck colours and replace none of them. The logo's own red, green and yellow are not tokens: they stay in the logo files, because those hues carry alert meaning in the app.
- **Colour for state.** Status is a pair: `success`, `warning`, `danger` or `info` for ink, the matching `-bg` token for the fill, plus a 1px border of the ink colour at 40% opacity. Always add a word or a count; never rely on colour alone. Follow the flight-deck alert convention: `danger` (red) for warnings, `warning` (amber) for cautions, `info` for advisories. Do not use red, amber, yellow or green for decoration or navigation. Flight category uses `metar-vfr` green, `metar-mvfr` blue, `metar-ifr` red and `metar-lifr` magenta, as the FAA and National Weather Service draw them, with `metar-ink` text and the category name written out.
- **One primary action.** At most one `primary` button per screen. All others are plain `card` buttons.
- **Route card.** The flight in progress is the only block that uses `route`, `route-footer` and `route-rule`. Keep it to one per screen. Text on it is `route-ink` and `route-ink-muted`.
- **Dock.** The active item in the bottom dock carries the cyan `dock-active` marker with `dock-ink` text. It is cyan on purpose: red, amber, yellow and green are kept for alerts and status.
- **Radius and spacing.** Buttons `radius-md`, badges `radius-pill`, everything else `radius-sm`. Space blocks with `space-8` and `space-10` inside groups, `space-22` between groups, `space-28` around the screen.
- **Touch.** Buttons are at least `touch-target` (44px) tall.
- **Focus.** A focused control gets a 2px `ring` outline offset by 2px, in both themes.
- **Borders over shadows.** Depth comes from the hairline border first; `shadow-card` is faint and `shadow-raised` is used only on the route card.
- **Dark theme.** Same token names, lighter inks on deep navy surfaces. `primary` becomes a light blue, so its text (`primary-foreground`) becomes dark navy.

## Iconography and assets

No logo, icon set or imagery was supplied, so none is included. Set the name "IJV EFB" in `page-title`. Do not draw a mark or add an icon library without one being provided.

## Using the components

Each component under `components/` has a live preview and a guideline. Their styles are in `components/bundle.css` and use class names that start with `efb-`; they read only tokens, so both themes work by setting `data-theme="light"` or `data-theme="dark"` on the root element.
