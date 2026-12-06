// Runway wind components. METAR wind and OurAirports headings are both TRUE, so no declination is applied.

export const CALM_KT = 3

const rad = degrees => (degrees * Math.PI) / 180
const num = value => (value === null || value === undefined || value === "" || !Number.isFinite(Number(value)) ? null : Number(value))
const round1 = value => Math.round(value * 10) / 10

// Adapter for aviationweather METAR JSON: wdir may be "VRB", wspd/wgst may be absent.
export function metarWind(observed) {
  const direction = num(observed?.wdir)
  return {
    direction,
    variable: String(observed?.wdir ?? "").toUpperCase() === "VRB",
    speed: num(observed?.wspd) ?? 0,
    gust: num(observed?.wgst),
  }
}

// Runway number from an ident such as "02L" -> 2; falls back to heading/10; null when neither is known.
function endNumber(ident, heading) {
  const n = parseInt(ident, 10)
  if (Number.isFinite(n)) return n
  return heading === null ? null : Math.round(heading / 10) % 36 || 36
}

// Missing heading falls back to the ident number x 10 (magnetic, so approximate); null if no ident either.
function endHeading(heading, ident) {
  const h = num(heading)
  if (h !== null) return ((h % 360) + 360) % 360
  const n = parseInt(ident, 10)
  return Number.isFinite(n) ? (n * 10) % 360 : null
}

// Components for a single wind speed. Unknown direction (VRB/missing) or heading yields null components.
function components(heading, direction, speed) {
  if (heading === null || direction === null || speed === null) return { head: null, cross: null, side: null }
  const angle = rad(direction - heading)
  const head = speed * Math.cos(angle)
  const cross = speed * Math.sin(angle) // > 0: wind from the right of the runway heading
  return { head: round1(head), cross: round1(Math.abs(cross)), side: cross >= 0 ? "R" : "L" }
}

/**
 * Per runway end: { end, heading, headwind, crosswind, crossSide, tailwind, gustHeadwind, gustCrosswind,
 * length, closed, runway (index), number }. crosswind is a magnitude; crossSide is the side the wind comes from.
 * headwind < 0 is a tailwind. Components are null when the wind is variable or the heading is unknown.
 */
export function runwayWinds(runways, { direction = null, speed = 0, gust = null, variable = false } = {}) {
  const dir = variable ? null : num(direction)
  const ends = []
  ;(runways || []).forEach((runway, index) => {
    for (const [ident, heading] of [[runway.le, runway.le_heading], [runway.he, runway.he_heading]]) {
      if (!ident) continue
      const h = endHeading(heading, ident)
      const base = components(h, dir, num(speed) ?? 0)
      const gusts = num(gust) === null ? base : components(h, dir, num(gust))
      ends.push({
        end: ident,
        heading: h,
        headwind: base.head,
        crosswind: base.cross,
        crossSide: base.side,
        tailwind: base.head !== null && base.head < 0,
        gustHeadwind: gusts.head,
        gustCrosswind: gusts.cross,
        length: runway.length_m ?? null,
        closed: Boolean(runway.closed),
        runway: index,
        number: endNumber(ident, h),
      })
    }
  })
  return ends
}

/**
 * Ends sorted best first, each with `active` (estimated in-use) set:
 * - Wind >= 3 kt with a known direction: runways form groups by their two end numbers (02L/20R and 02R/20L
 *   are one group); the end with the best headwind wins and every end in the group with that number is active,
 *   so parallels are all marked. Sorted by headwind descending, ties by length.
 * - Calm (< 3 kt) or variable/unknown direction: no end is preferred by wind; both directions of the longest
 *   open runway group are active, and ends are sorted by length. Other groups are not active.
 * Closed runways are returned but never active.
 */
export function estimateActive(runways, wind) {
  const ends = runwayWinds(runways, wind)
  const calm = wind?.variable || num(wind?.direction) === null || (num(wind?.speed) ?? 0) < CALM_KT
  const len = end => end.length ?? 0
  const groups = new Map()
  for (const end of ends) {
    if (end.closed) continue
    const opposite = ends.find(other => other.runway === end.runway && other !== end)
    const pair = [end.number, opposite?.number ?? end.number].sort((a, b) => a - b).join("-")
    if (!groups.has(pair)) groups.set(pair, [])
    groups.get(pair).push(end)
  }
  const active = new Set()
  if (calm) {
    const longest = [...groups.values()].sort((a, b) => Math.max(...b.map(len)) - Math.max(...a.map(len)))[0]
    for (const end of longest || []) active.add(end)
  } else {
    for (const group of groups.values()) {
      const best = group.reduce((a, b) => (b.headwind ?? -Infinity) > (a.headwind ?? -Infinity) ? b : a)
      for (const end of group) if (end.number === best.number) active.add(end)
    }
  }
  return ends
    .map(end => ({ ...end, active: active.has(end) }))
    .sort((a, b) => calm
      ? len(b) - len(a)
      : (b.headwind ?? -Infinity) - (a.headwind ?? -Infinity) || len(b) - len(a))
}
