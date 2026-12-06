import { useEffect, useMemo, useState } from "react"
import { RotateCw, TriangleAlert } from "lucide-react"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Section } from "@/components/ui/section"
import { Skeleton } from "@/components/ui/skeleton"
import { Stat, StatGrid } from "@/components/ui/stat"
import { CALM_KT, estimateActive, metarWind } from "./runways"

const W = 480
const H = 300
const PAD_X = 70
const PAD_Y = 48
const rad = degrees => (degrees * Math.PI) / 180
const coord = value => (value == null || value === "" || !Number.isFinite(Number(value)) ? null : Number(value))
const bearing = heading => (heading == null ? "—" : `${String(Math.round(heading) % 360).padStart(3, "0")}° T`)
const knots = value => `${Math.abs(value)} kt`

function useRunways(icao, attempt) {
  const key = `${icao}:${attempt}`
  const [result, setResult] = useState({})
  useEffect(() => {
    let stale = false
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 20000)
    fetch(`/ops/index.php?runways=1&icao=${encodeURIComponent(icao)}`, { signal: controller.signal })
      .then(response => {
        if (!response.ok) throw new Error("status")
        return response.json()
      })
      .then(data => !stale && setResult({ key, data: Array.isArray(data) ? data : [] }))
      .catch(() => !stale && setResult({ key, error: "Runway data is temporarily unavailable." }))
      .finally(() => clearTimeout(timer))
    return () => {
      stale = true
      controller.abort()
      clearTimeout(timer)
    }
  }, [icao, attempt, key])
  return result.key === key ? result : { loading: true }
}

// Equirectangular projection around the airport, north up. Returns null unless at least one runway has all four coordinates.
function layout(runways) {
  const drawn = runways.map((runway, index) => {
    const [a, b, c, d] = [runway.le_lat, runway.le_lon, runway.he_lat, runway.he_lon].map(coord)
    return [a, b, c, d].includes(null) ? null : { index, runway, lat: [a, c], lon: [b, d] }
  }).filter(Boolean)
  if (!drawn.length) return null
  const lats = drawn.flatMap(item => item.lat)
  const lons = drawn.flatMap(item => item.lon)
  const lat0 = (Math.min(...lats) + Math.max(...lats)) / 2
  const lon0 = (Math.min(...lons) + Math.max(...lons)) / 2
  const k = Math.cos(rad(lat0))
  const project = (lat, lon) => [(lon - lon0) * k, lat0 - lat]
  const points = drawn.map(item => [project(item.lat[0], item.lon[0]), project(item.lat[1], item.lon[1])])
  const xs = points.flat().map(point => point[0])
  const ys = points.flat().map(point => point[1])
  const spanX = Math.max(...xs) - Math.min(...xs)
  const spanY = Math.max(...ys) - Math.min(...ys)
  const scale = Math.min(spanX ? (W - 2 * PAD_X) / spanX : Infinity, spanY ? (H - 2 * PAD_Y) / spanY : Infinity)
  if (!Number.isFinite(scale)) return null
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2
  const cy = (Math.min(...ys) + Math.max(...ys)) / 2
  const place = ([x, y]) => [W / 2 + (x - cx) * scale, H / 2 + (y - cy) * scale]
  return drawn.map((item, i) => ({ ...item, ends: points[i].map(place) }))
}

function Diagram({ airport, runways, ends, wind, activeLabel }) {
  const geometry = useMemo(() => layout(runways), [runways])
  if (!geometry) return null
  const active = new Set(ends.filter(end => end.active).map(end => `${end.runway}:${end.end}`))
  const showWind = wind.direction !== null && !wind.variable && wind.speed >= CALM_KT
  const label = `Aerodrome diagram for ${airport}, north up. Estimated active runways: ${activeLabel}.` +
    (showWind ? ` Wind from ${Math.round(wind.direction)} degrees at ${wind.speed} knots.` : "")
  return <svg className="h-auto w-full rounded-sm border border-border bg-muted" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}>
    {geometry.map(({ index, runway, ends: [p, q] }) => {
      const idents = [runway.le, runway.he]
      const isActive = idents.some(ident => active.has(`${index}:${ident}`))
      return <g key={index}>
        <line x1={p[0]} y1={p[1]} x2={q[0]} y2={q[1]} strokeWidth={isActive ? 11 : 7} strokeDasharray={runway.closed ? "6 4" : undefined}
          className={runway.closed ? "stroke-status-danger" : isActive ? "stroke-primary" : "stroke-muted-foreground/60"} />
        {[[p, q, runway.le], [q, p, runway.he]].map(([from, to, ident]) => {
          if (!ident) return null
          const length = Math.hypot(from[0] - to[0], from[1] - to[1]) || 1
          const x = from[0] + ((from[0] - to[0]) / length) * 20
          const y = from[1] + ((from[1] - to[1]) / length) * 20
          return <text key={ident} x={x} y={y} textAnchor="middle" dominantBaseline="central"
            className={`fill-foreground font-mono text-[15px] ${active.has(`${index}:${ident}`) ? "font-bold" : ""}`}>{ident}</text>
        })}
      </g>
    })}
    <g transform="translate(30 56)" className="stroke-foreground" fill="none" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M0 20V-12M-5 -4L0 -12L5 -4" />
      <text x="0" y="-22" textAnchor="middle" className="fill-foreground stroke-none font-mono text-[15px] font-semibold">N</text>
    </g>
    {showWind && <g aria-hidden="true">
      <path transform={`translate(${W - 36} 60) rotate(${wind.direction + 180})`} d="M0 18V-18M-6 -10L0 -18L6 -10"
        className="stroke-status-info" fill="none" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      <text x={W - 36} y="98" textAnchor="middle" className="fill-foreground font-mono text-[14px]">{String(Math.round(wind.direction)).padStart(3, "0")}°</text>
    </g>}
  </svg>
}

function crossTone(end) {
  const cross = Math.max(end.crosswind ?? 0, end.gustCrosswind ?? 0)
  if (cross >= 30) return ["text-status-danger", "Very strong crosswind"]
  if (cross >= 20) return ["text-status-warning", "Strong crosswind"]
  return ["", null]
}

function EndCard({ end, runway }) {
  const [crossClass, crossWord] = crossTone(end)
  const head = end.headwind
  const gustHead = end.gustHeadwind
  const gusting = end.gustCrosswind !== null && end.gustCrosswind !== end.crosswind
  const size = [runway.length_m, runway.width_m].map(value => (value == null ? "—" : Math.round(value)))
  return <li className="space-y-3 rounded-sm border border-border bg-muted p-3">
    <div className="flex flex-wrap items-center gap-2">
      <h4 className="font-mono text-lg font-semibold">{end.end}</h4>
      {end.active && <Badge className="bg-status-info-bg text-status-info">Estimated active</Badge>}
      {end.closed && <Badge variant="destructive">Closed</Badge>}
    </div>
    <StatGrid className="sm:grid-cols-2">
      <Stat label={end.tailwind ? "Tailwind" : "Headwind"}
        value={head === null ? "—" : <span className={end.tailwind ? "text-status-warning" : ""}>{knots(head)}</span>}
        hint={gustHead !== null && gustHead !== head ? `Gust ${knots(gustHead)}` : undefined} />
      <Stat label="Crosswind"
        value={end.crosswind === null ? "—" : <span className={crossClass}>{knots(end.crosswind)} {end.crossSide}</span>}
        hint={[gusting ? `Gust ${knots(end.gustCrosswind)}` : null, crossWord].filter(Boolean).join(" · ") || undefined} />
      <Stat label="Size" value={`${size[0]} × ${size[1]} m`} />
      <Stat label="True bearing" value={bearing(end.heading)} />
      <Stat label="Surface" value={runway.surface || "—"} className="col-span-2" />
    </StatGrid>
  </li>
}

function windText(wind) {
  if (wind.variable) return `VRB / ${wind.speed} kt`
  if (wind.direction === null) return "—"
  if (wind.speed < CALM_KT) return "Calm"
  const gust = wind.gust === null ? "" : ` G${wind.gust}`
  return `${String(Math.round(wind.direction)).padStart(3, "0")}° / ${wind.speed}${gust} kt`
}

export function RunwayAnalysis({ airport, metar }) {
  const [attempt, setAttempt] = useState(0)
  const runways = useRunways(airport, attempt)
  const observed = metar.data
  const wind = useMemo(() => metarWind(observed), [observed])
  const ends = useMemo(() => {
    const estimated = estimateActive(runways.data ?? [], wind)
    return observed ? estimated : estimated.map(end => ({ ...end, active: false }))
  }, [runways.data, wind, observed])

  if (runways.loading || metar.loading) {
    return <Section title="Runway analysis" aria-busy="true">
      <Skeleton className="h-14 w-full" aria-label="Loading runway analysis" />
      <Skeleton className="mt-3 h-48 w-full" />
    </Section>
  }
  if (runways.error) {
    return <Section title="Runway analysis">
      <Alert variant="destructive">
        <TriangleAlert aria-hidden="true" />
        <AlertDescription>
          <p>{runways.error} Check your connection and retry.</p>
          <Button className="mt-2 min-h-11" variant="outline" onClick={() => setAttempt(attempt + 1)}><RotateCw />Retry</Button>
        </AlertDescription>
      </Alert>
    </Section>
  }
  if (!runways.data.length) return <p className="panel secondary-copy p-5">No runway data for {airport}.</p>

  const activeEnds = ends.filter(end => end.active).map(end => end.end).sort()
  const activeLabel = activeEnds.join(", ") || "none"
  const longest = Math.max(0, ...runways.data.map(runway => runway.length_m ?? 0))
  const calm = observed && !wind.variable && wind.direction !== null && wind.speed < CALM_KT
  const note = !observed ? "METAR wind is unavailable, so no runway is estimated active."
    : wind.variable ? "Wind is variable: no runway is preferred by wind, so the longest open runway is estimated."
      : wind.direction === null ? "Wind direction is not reported: the longest open runway is estimated."
        : calm ? `Wind is calm (under ${CALM_KT} kt): no runway is preferred by wind, so the longest open runway is estimated.` : null

  return <Section title="Runway analysis">
    <div className="space-y-4">
      <StatGrid>
        <Stat label="Active arrival runway(s)" value={activeEnds.join(" · ") || "—"} />
        <Stat label="Active departure runway(s)" value={activeEnds.join(" · ") || "—"} />
        <Stat label="METAR wind" value={observed ? windText(wind) : "—"} />
      </StatGrid>
      <p className="secondary-copy">Live runway usage is not tracked. Runways are estimated from the current METAR wind.{note && ` ${note}`}</p>
      <figure className="space-y-2">
        <Diagram airport={airport} runways={runways.data} ends={ends} wind={wind} activeLabel={activeLabel} />
        <figcaption className="text-xs text-muted-foreground">
          {runways.data.length} runway{runways.data.length === 1 ? "" : "s"}{longest > 0 && ` · longest ${Math.round(longest)}m`}
        </figcaption>
      </figure>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" aria-label={`${airport} runway ends`}>
        {ends.map(end => <EndCard key={`${end.runway}:${end.end}`} end={end} runway={runways.data[end.runway]} />)}
      </ul>
    </div>
  </Section>
}
