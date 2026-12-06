import { ChevronRight, CloudSun, FileText, LifeBuoy, Plane, TriangleAlert, UserRound } from "lucide-react"
import { useEffect, useMemo, useState } from "react"
import { Stat, StatGrid } from "@/components/ui/stat"
import { briefingSummary, dispatchId, enrouteDuration, field, flightNumber, flightProgress, navlogLegs, phaseNotamCounts, weightsAndFuel } from "./dispatch"
import { categoryStyles, useWeatherReport } from "./weather"

const clock = epoch => epoch ? `${new Date(epoch * 1000).toISOString().slice(11, 16).replace(":", "")}Z` : "—"
const dateTime = epoch => epoch ? `${new Date(epoch * 1000).toLocaleDateString("en-GB", { day: "2-digit", month: "short", timeZone: "UTC" })} ${clock(epoch)}` : "—"
const phaseStyles = { Scheduled: "bg-muted text-muted-foreground", "Taxi out": "bg-accent text-accent-foreground", "En route": "bg-primary text-primary-foreground", Arrived: "bg-accent text-accent-foreground" }
const codes = airport => [airport?.icao, airport?.iata].filter(Boolean).join("/") || "—"

function WeightsFuel({ flight }) {
  const data = useMemo(() => weightsAndFuel(flight), [flight])
  const amount = value => value == null ? "—" : `${new Intl.NumberFormat("en-GB").format(Math.round(value))}${data.unit ? ` ${data.unit}` : ""}`
  const items = [
    ["T/O gross wt", data.takeoffWeight], ["Block fuel", data.block], ["Fuel at TOC", data.toc], ["Min diversion fuel", data.mdf],
    ["Landing wt", data.landingWeight], ["Min fuel for T/O", data.minTakeoff], ["Plan landing fuel", data.landing], ["MDF margin", data.mdfMargin],
  ]
  if (items.every(([, value]) => value == null)) return null
  const short = data.mdfMargin != null && data.mdfMargin < 0
  return <section className="briefing-card" aria-label="Weights and fuel">
    <StatGrid className="grid-cols-2 sm:grid-cols-4">
      {items.map(([label, value]) => <Stat key={label} label={label}
        value={label === "MDF margin" && short ? <span className="text-status-danger">{amount(value)}</span> : amount(value)}
        hint={label === "MDF margin" && short ? "Below min diversion fuel" : undefined} />)}
    </StatGrid>
  </section>
}

function useLiveProgress(flight, enabled) {
  const [live, setLive] = useState(null)
  const flightCode = flightNumber(flight)
  const number = field(flight.general, "flight_number")
  const from = field(flight.origin, "icao_code")
  const to = field(flight.destination, "icao_code")

  useEffect(() => {
    setLive(null)
    if (!enabled || !number || !from || !to) return
    const controller = new AbortController()
    const { signal } = controller
    const query = new URLSearchParams({ flight_progress: flightCode, number, from, to })
    async function refresh() {
      if (document.hidden) return
      let progress = null
      try {
        const response = await fetch(`/ops/index.php?${query}`, { signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]) })
        if (response.status === 200 && response.headers.get("Content-Type")?.includes("application/json")) progress = await response.json()
      } catch { /* use the Navlog estimate if vAMSYS is unavailable */ }
      if (!signal.aborted) setLive(progress)
    }
    refresh()
    const timer = setInterval(refresh, 60000)
    return () => { controller.abort(); clearInterval(timer) }
  }, [enabled, flightCode, number, from, to])

  return enabled ? live : null
}

function FlightProgress({ flight, entries, now, liveProgress }) {
  const legs = useMemo(() => navlogLegs(flight.navlog, field(flight.origin, "icao_code")), [flight])
  const live = useLiveProgress(flight, liveProgress)
  const local = flightProgress(flight, legs, entries, now)
  const phase = live ? live.phase || "Live flight" : local.phase
  const percent = live?.percent ?? (live ? null : Math.round(local.fraction * 100))
  return <div className="route-progress">
    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
      <span className={`rounded-sm px-2 py-0.5 font-semibold ${phaseStyles[phase] ?? phaseStyles["En route"]}`}>{phase}</span>
      <span className="font-mono text-route-muted">
        {!live && local.totalNm != null && `${local.flownNm} / ${Math.round(local.totalNm)} NM · `}
        {percent == null ? "Progress unavailable" : `${percent}%`}
        {live ? <span className="font-sans"> · vAMSYS</span> : local.basis && <span className="font-sans"> · from {local.basis}</span>}
      </span>
    </div>
    {percent != null && <div role="progressbar" aria-label={`Flight progress ${field(flight.origin, "icao_code")} to ${field(flight.destination, "icao_code")}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}
      aria-valuetext={`${phase}, ${percent}%`} className="route-track">
      <div className="route-fill" style={{ width: `${percent}%` }} />
      <Plane aria-hidden="true" className="route-plane" style={{ left: `${percent}%` }} />
    </div>}
    <dl className="flex justify-between gap-4 font-mono text-sm">
      <div><dt className="sr-only">Departure</dt><dd><span className="font-sans text-xs text-route-muted">{entries.dep?.out ? "Off-block" : "ETD"} </span>{clock(local.etd)}</dd></div>
      <div className="text-right"><dt className="sr-only">Arrival</dt><dd><span className="font-sans text-xs text-route-muted">ETA </span>{clock(live?.eta || local.eta)}</dd></div>
    </dl>
  </div>
}

function RouteEnd({ airport, role, className = "" }) {
  return <div className={`min-w-0 ${className}`}>
    <p className="sr-only">{role}</p>
    <p className="route-code">{codes(airport)}</p>
    <p className="truncate text-xs text-route-muted" title={airport?.name ?? undefined}>{airport?.name ?? "—"}</p>
  </div>
}

function NotamTile({ phase, airports, count, open }) {
  const missing = count == null
  return <button type="button" className="briefing-tile" onClick={open} disabled={missing}
    aria-label={`${phase} NOTAMs, ${airports || "no airport planned"}: ${missing ? "unavailable" : count}`}>
    <span className="briefing-tile-head"><TriangleAlert aria-hidden="true" />{phase}</span>
    <span className="font-mono text-xs text-muted-foreground">{airports || "No airport planned"}</span>
    <span className="briefing-count">{missing ? "—" : count}<small>{count === 1 ? "NOTAM" : "NOTAMs"}</small></span>
  </button>
}

function WeatherTile({ phase, code, now, open }) {
  // New METAR each half hour while Home stays mounted
  const report = useWeatherReport(code, Math.floor(now / 1800), "metar")
  const observed = report.data
  const category = observed?.fltCat
  const minutes = Number(observed?.obsTime) > 0 ? Math.max(0, Math.round((now - Number(observed.obsTime)) / 60)) : null
  const age = minutes == null ? null : minutes < 60 ? `${minutes} min ago` : `${Math.floor(minutes / 60)} h ${minutes % 60} min ago`
  const status = !code ? "No airport planned" : report.loading ? "Loading METAR…" : report.error ? "METAR unavailable" :
    !observed ? "No METAR available" : category || "No flight category"
  const detail = report.error ? "Open weather to retry" : minutes == null ? null :
    `Observed ${clock(Number(observed.obsTime))} · ${age}${minutes > 120 ? " · stale" : ""}`
  return <button type="button" className={`briefing-tile weather-tile ${categoryStyles[category] ?? ""}`} data-category={categoryStyles[category] ? category : undefined}
    onClick={() => open(code)} disabled={!code} aria-busy={report.loading || undefined}
    aria-label={[`${phase} weather${code ? ` ${code}` : ""}`, status, detail].filter(Boolean).join(", ")}>
    <span className="briefing-tile-head"><CloudSun aria-hidden="true" />{phase} weather</span>
    <span className="font-mono text-xs">{code || "—"}</span>
    <span className="weather-tile-status">{status}</span>
    {detail && <span className="text-xs">{detail}</span>}
  </button>
}

export function BriefingDashboard({ flight, entries, navigate, openFlightView, openWeather, liveProgress }) {
  const [now, setNow] = useState(() => Date.now() / 1000)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now() / 1000), 60000)
    return () => clearInterval(timer)
  }, [])
  const summary = useMemo(() => briefingSummary(flight), [flight])
  const notams = useMemo(() => phaseNotamCounts(flight), [flight])
  const [alternate, ...moreAlternates] = summary.alternates
  const openNotams = () => navigate("notams")
  const aircraftType = [summary.aircraft.type, summary.aircraft.name].filter(Boolean).join(" · ")

  return <div className="briefing">
    <div className="briefing-main">
      <section className="route-banner" aria-labelledby="briefing-flight">
        <header className="route-header">
          <h2 id="briefing-flight">{flightNumber(flight) || "Active flight"}</h2>
          <button type="button" className="route-action" onClick={() => navigate("flight")}>Open flight<ChevronRight aria-hidden="true" /></button>
        </header>
        <div className="route-body">
          <div className="min-w-0 flex-1">
            <div className="flex justify-between gap-4">
              <RouteEnd airport={summary.origin} role="Departure" />
              <RouteEnd airport={summary.destination} role="Destination" className="text-right" />
            </div>
            <FlightProgress key={dispatchId(flight)} flight={flight} entries={entries} now={now} liveProgress={liveProgress} />
          </div>
          <div className="route-alternate">
            <RouteEnd airport={alternate} role="Alternate" />
            <p className="text-xs font-semibold text-route-muted">Alternate{moreAlternates.length > 0 && ` · +${moreAlternates.length} more`}</p>
          </div>
        </div>
        <footer className="route-footer">
          <dl>
            {[["Block time", summary.blockTime], ["Flight time", summary.flightTime], ["Time to alternate", summary.alternateTime]].map(([label, seconds]) =>
              <div key={label}><dt>{label}</dt><dd>{enrouteDuration(seconds) ?? "—"}</dd></div>)}
          </dl>
          <button type="button" className="route-action" onClick={() => navigate("diversion")}><LifeBuoy aria-hidden="true" />All alternates</button>
        </footer>
      </section>
      <WeightsFuel flight={flight} />
      <div className="briefing-tiles">
        <NotamTile phase="Departure" airports={summary.origin.icao} count={notams.departure} open={openNotams} />
        <NotamTile phase="Alternates" airports={summary.alternates.map(airport => airport.icao).join(" · ")} count={notams.alternates} open={openNotams} />
        <NotamTile phase="Arrival" airports={summary.destination.icao} count={notams.arrival} open={openNotams} />
        <WeatherTile phase="Departure" code={summary.origin.icao} now={now} open={openWeather} />
        <WeatherTile phase="Alternate" code={alternate?.icao} now={now} open={openWeather} />
        <WeatherTile phase="Arrival" code={summary.destination.icao} now={now} open={openWeather} />
      </div>
    </div>
    <aside className="briefing-side" aria-label="Dispatch">
      <button type="button" className="briefing-card briefing-card-action" onClick={() => openFlightView("ofp")}
        aria-label={`Open flight plan${summary.plan ? ` ${summary.plan}` : ""}, by ${summary.dispatcher ?? "unknown dispatcher"}, computed ${dateTime(summary.computed)}`}>
        <span className="briefing-card-title"><FileText aria-hidden="true" />Flight Plan<ChevronRight aria-hidden="true" className="ml-auto" /></span>
        <span className="briefing-value">{summary.plan ? `Plan ${summary.plan}` : "—"}</span>
        <span className="briefing-meta">By {summary.dispatcher ?? "—"}</span>
        <span className="briefing-meta">Computed {dateTime(summary.computed)}</span>
      </button>
      <section className="briefing-card" aria-labelledby="briefing-crew">
        <h2 id="briefing-crew" className="briefing-card-title"><UserRound aria-hidden="true" />Crew</h2>
        <ul className="space-y-2">
          {summary.crew.map(({ role, name }) => <li key={role}>
            <p className="text-sm font-semibold">{name ?? "—"}</p>
            <p className="briefing-meta">{role}</p>
          </li>)}
        </ul>
      </section>
      <section className="briefing-card" aria-labelledby="briefing-aircraft">
        <h2 id="briefing-aircraft" className="briefing-card-title"><Plane aria-hidden="true" />Aircraft</h2>
        <p className="briefing-value">{summary.aircraft.reg ?? "—"}</p>
        <p className="briefing-meta">{aircraftType || "—"}</p>
        <p className="briefing-meta">Engines {summary.aircraft.engines ?? "—"}</p>
      </section>
    </aside>
  </div>
}
