import { useEffect, useMemo, useRef, useState } from "react"
import {
  BookMarked, BookOpen, Calculator, CalendarDays, ChartColumnIncreasing, ChevronDown, ChevronLeft, ClipboardCheck, Clock as ClockIcon, CloudSun, Database, Droplet,
  ExternalLink, FileText, Fuel, Gauge, Globe, House, LifeBuoy, LogOut, Map, Menu, NotebookPen, Radio, Settings as SettingsIcon, Shield, TriangleAlert,
  UserCircle, Users, Wifi, WifiOff, Wind, X,
} from "lucide-react"
import { createRoot } from "react-dom/client"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Charts, Checklists } from "./documents"
import { flightNetwork, sendTelex, validCallsign } from "./acars"
import { Acars } from "./acars-page"
import { dispatchId, field, flightAircraft, flightAirports, flightNumber, fooNameKey, importDispatch, importVamsysDispatch, loadDispatch, loadNavlogEntries, saveDispatch, saveNavlogEntries, withFooName } from "./dispatch"
import { FlightFolder, ofpViews } from "./flight"
import { Home } from "./home"
import { loadsheetTelex } from "./loadsheet"
import { generateManifest } from "./manifest"
import { Diversion } from "./diversion.jsx"
import { FlightMap, FuelMonitoring, Navlog } from "./navlog"
import { Manifest, Notams, Notes, Performance, WindMatrix } from "./tools"
import { Logbook, Roster, Statistics } from "./records"
import { Weather } from "./weather"
import { appearanceOptions, useAppearance } from "./appearance"
import { Profile } from "./profile"
import { Settings } from "./settings"
import { TaxiOverspeed } from "./taxi"
import "@fontsource-variable/inter/wght.css"
import "./index.css"

const config = JSON.parse(document.getElementById("efb-config").textContent)
const dispatchKey = `ijv-efb-dispatch:${config.pilotCallsign}`
const navlogKey = `ijv-efb-navlog:${config.pilotCallsign}`
// Sidebar groups, Mission+ style. Item: [page, flight folder view, label, icon, needs a dispatch]; `soon` items are listed but unavailable, `href` items open vAMSYS.
const navGroups = [
  [null, [["home", null, "Home", House]]],
  ["Flight briefing", [
    ["flight", "ofp", "OFP", FileText, true],
    ["navlog", null, "Navlog", Map, true],
    ["winds", null, "Wind Matrix", Wind, true],
    ["fuel", null, "Fuel Monitoring", Fuel, true],
    ["notams", null, "NOTAMs", TriangleAlert, true],
    ["weather", null, "Weather", CloudSun],
    ["diversion", null, "Diversion", LifeBuoy, true],
    ["charts", null, "Charts", BookOpen],
    ...(config.acars ? [["acars", null, "ACARS", Radio]] : []),
  ]],
  ["Performance & operations", [
    ["performance", null, "Performance", Calculator, true],
    ["manifest", null, "Manifest", Users, true],
    ["checklists", null, "Checklists", ClipboardCheck],
    ["notes", null, "Notes", NotebookPen],
    ["soon", null, "Fuel Req", Droplet],
    ["soon", null, "NOTOC", ClipboardCheck],
    ["soon", null, "Delay Codes", ClockIcon],
    ["soon", null, "Air Safety Report", Shield],
  ]],
  ["Pilot", [
    ["roster", null, "Roster", CalendarDays],
    ["statistics", null, "Statistics", ChartColumnIncreasing],
    ["logbook", null, "Logbook", BookMarked],
    ["map", null, "Map", Globe],
    ["taxi", null, "Taxi Overspeed", Gauge],
    ["href", "https://vamsys.io/phoenix/flight-center/booking", "vAMSYS", Database],
    ["profile", null, "Profile", UserCircle],
    ["settings", null, "Settings", SettingsIcon],
  ]],
]

function Dock({ active, flightView, hasFlight, navigate, openFlightView, open, onClose }) {
  const close = useRef(null)
  useEffect(() => {
    if (!open) return
    const frame = requestAnimationFrame(() => close.current?.focus())
    function escape(event) { if (event.key === "Escape") onClose() }
    window.addEventListener("keydown", escape)
    return () => { cancelAnimationFrame(frame); window.removeEventListener("keydown", escape) }
  }, [open])
  return <>
    {open && <button className="nav-scrim" type="button" aria-label="Close navigation" onClick={onClose} />}
    <aside id="module-navigation" className={`module-dock ${open ? "is-open" : ""}`} aria-label="EFB navigation">
      <div className="module-dock-header"><strong>Flight deck</strong><Button ref={close} variant="ghost" size="icon" className="nav-close" onClick={onClose} aria-label="Close navigation"><X /></Button></div>
      <nav className="module-dock-list" aria-label="Modules">
        {navGroups.map(([title, items]) => <div key={title ?? "main"} role="group" aria-label={title ?? "Main"} className="module-dock-group">
          {title && <p className="module-dock-heading">{title}</p>}
          {items.map(([id, view, label, Icon, needsFlight]) => id === "href"
            ? <Button key={label} asChild variant="ghost" className="dock-button"><a href={view} target="_blank" rel="noopener noreferrer" onClick={onClose}>
              <Icon aria-hidden="true" />{label}<ExternalLink className="ml-auto opacity-70" aria-hidden="true" /><span className="sr-only"> (opens in new tab)</span>
            </a></Button>
            : id === "soon"
              ? <Button key={label} variant="ghost" className="dock-button" disabled><Icon aria-hidden="true" />{label}<span className="dock-note">Soon</span></Button>
              : <Button key={label} variant="ghost" className="dock-button"
                disabled={needsFlight && !hasFlight} title={needsFlight && !hasFlight ? "Import a dispatch first" : undefined}
                aria-current={active === id && (!view || view === flightView || (view === "ofp" && ofpViews.includes(flightView))) ? "page" : undefined}
                onClick={() => { onClose(); view ? openFlightView(view) : navigate(id) }}>
                <Icon aria-hidden="true" />{label}
              </Button>)}
        </div>)}
      </nav>
    </aside>
  </>
}

function Clock() {
  const [time, setTime] = useState(() => new Date())
  useEffect(() => {
    const timer = setInterval(() => setTime(new Date()), 1000)
    return () => clearInterval(timer)
  }, [])
  return <time className="shrink-0 font-mono text-xs font-semibold tabular-nums sm:text-sm" aria-label="UTC clock">
    {time.toISOString().slice(11, 16)}Z
  </time>
}

function ConnectionStatus() {
  const [online, setOnline] = useState(() => navigator.onLine)
  useEffect(() => {
    const update = () => setOnline(navigator.onLine)
    window.addEventListener("online", update)
    window.addEventListener("offline", update)
    return () => {
      window.removeEventListener("online", update)
      window.removeEventListener("offline", update)
    }
  }, [])
  const Icon = online ? Wifi : WifiOff
  const label = online ? "Browser online" : "Browser offline"
  return <span className="home-connection" data-online={online} role="status" aria-label={label} title={label}><Icon aria-hidden="true" /></span>
}

function Toolbar({ active, flight, goBack, accountOpen, setAccountOpen, setMenuOpen, menuOpen }) {
  const [appearance, chooseAppearance] = useAppearance()
  const origin = field(flight?.origin, "icao_code")
  const destination = field(flight?.destination, "icao_code")
  return <header className={active === "home" ? "app-toolbar home-toolbar" : "app-toolbar"}>
    <div className="flex min-w-0 items-center gap-2">
      <Button className="toolbar-button menu-trigger" variant="outline" size="icon" onClick={() => setMenuOpen(true)} aria-label="Open navigation" aria-expanded={menuOpen} aria-controls="module-navigation"><Menu /></Button>
      {active !== "home" && <Button className="toolbar-button back-trigger" variant="outline" size="icon" onClick={goBack} aria-label="Back"><ChevronLeft /></Button>}
      <div className="clock-tile"><Clock /></div>
      {flight && active !== "home" && <span className="toolbar-flight">
        {flightNumber(flight) && <strong>{flightNumber(flight)}</strong>} <span className="font-mono">{origin} → {destination}</span>
      </span>}
    </div>
    <div className="toolbar-account">
      {active === "home" && <ConnectionStatus />}
      <DropdownMenu open={accountOpen} onOpenChange={setAccountOpen}>
        <DropdownMenuTrigger asChild>
          <Button className="toolbar-button account-trigger" variant="outline" aria-label="Pilot account">
            <UserCircle />
            {active === "home" ? <>
              <span className="account-name">{config.pilotName.replace(/^Capt\.\s+/i, "")}</span>
              <span className="account-callsign">{config.pilotCallsign}</span>
            </> : <span>{config.pilotCallsign}</span>}
            <ChevronDown className="account-chevron" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuLabel>{config.pilotName}</DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuLabel>Appearance</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={appearance} onValueChange={chooseAppearance} aria-label="Appearance">
            {appearanceOptions.map(([value, label, Icon]) => <DropdownMenuRadioItem key={value} value={value}>
              <Icon aria-hidden="true" />{label}
            </DropdownMenuRadioItem>)}
          </DropdownMenuRadioGroup>
          <DropdownMenuSeparator />
          {/* Logout is POST-only; the menu unmounts before a native form inside it could submit */}
          <DropdownMenuItem onSelect={() => { localStorage.removeItem(dispatchKey); localStorage.removeItem(navlogKey); fetch("/ops/index.php?logout=1", { method: "POST" }).finally(() => location.assign("/index.php")) }}><LogOut />Sign out</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  </header>
}

function App() {
  const [pages, setPages] = useState(() => config.acars && /^\/acars\/?$/.test(location.pathname) ? ["home", "acars"] : ["home"])
  const active = pages.at(-1)
  const [accountOpen, setAccountOpen] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [flight, setFlight] = useState(null)
  const [flightView, setFlightView] = useState("briefing")
  const [weatherAirport, setWeatherAirport] = useState("")
  const [chartAirport, setChartAirport] = useState("")
  const [chartMode, setChartMode] = useState("ijv")
  const [manifest, setManifest] = useState([])
  const [navlogEntries, setNavlogEntries] = useState({})
  const [startup, setStartup] = useState(null)
  const startupAbort = useRef(null)
  const airports = useMemo(() => flightAirports(flight), [flight])

  useEffect(() => {
    if (active === "acars") {
      if (location.pathname !== "/acars") history.replaceState(null, "", "/acars")
    } else if (config.acars && /^\/acars\/?$/.test(location.pathname)) {
      history.replaceState(null, "", "/ops/index.php")
    }
  }, [active])

  function navigate(id) {
    setPages(previous => id === "home" ? ["home"] :
      previous.at(-1) === id ? previous : [...previous, id])
    window.scrollTo(0, 0)
  }

  function goBack() {
    setPages(previous => previous.length > 1 ? previous.slice(0, -1) : previous)
    window.scrollTo(0, 0)
  }

  function openFlightView(view) {
    setFlightView(view)
    navigate("flight")
  }

  function openNavlogEntry(id) {
    navigate("navlog")
    setTimeout(() => {
      const row = document.getElementById(id)
      row?.scrollIntoView({ block: "center" })
      row?.querySelector("input[aria-label^=\"Actual fuel\"]")?.focus({ preventScroll: true })
    })
  }

  function updateNavlogEntry(key, patch) {
    const next = { ...navlogEntries, [key]: { ...navlogEntries[key], ...patch } }
    setNavlogEntries(next)
    saveNavlogEntries(localStorage, navlogKey, dispatchId(flight), next)
  }

  useEffect(() => {
    const cached = loadDispatch(localStorage, dispatchKey)
    // Without a SimBrief ID the vAMSYS booking is authoritative: never restore an older SimBrief cache.
    const saved = config.simbriefId || cached?.flight?.vamsysBooking != null ? cached : null
    if (cached && !saved) localStorage.removeItem(dispatchKey)
    if (saved) activateFlight(saved.flight, saved.manifest)
    if (!config.freshLogin && config.simbriefId) return

    const controller = new AbortController()
    const { signal } = controller
    let timer
    function abort() {
      clearTimeout(timer)
      controller.abort()
      if (startupAbort.current === abort) startupAbort.current = null
    }
    startupAbort.current = abort
    window.addEventListener("pagehide", abort)

    function finish(text, error = false) {
      if (!signal.aborted) setStartup(text ? { text, error } : null)
      if (startupAbort.current === abort) startupAbort.current = null
    }

    async function reload() {
      const source = config.simbriefId ? "SimBrief" : "vAMSYS"
      setStartup({ text: config.simbriefId ? "Reloading the latest SimBrief flight plan…" : "Loading your active vAMSYS booking…", loading: !config.simbriefId })
      let latest
      try {
        const deadline = AbortSignal.any([signal, AbortSignal.timeout(25000)])
        latest = config.simbriefId ? await importDispatch(config.simbriefId, deadline) : await importVamsysDispatch(deadline)
        signal.throwIfAborted()
      } catch (error) {
        if (error.cause === "no-booking" && !signal.aborted) {
          setFlight(null)
          localStorage.removeItem(dispatchKey)
        }
        finish(`${source}: ${error.name === "TimeoutError" ? "Request timed out. Try again in Flight Folder." : error.message}`, true)
        return
      }
      activateFlight(latest, dispatchId(latest) === dispatchId(saved?.flight) ? saved?.manifest : undefined)
      if (!config.simbriefId) {
        if (config.freshLogin) finish(latest.bookingOnly ? "vAMSYS booking loaded. No OFP is linked to this booking." : "Flight plan loaded from your vAMSYS booking.")
        else finish(null)
        return
      }
      if (!config.acars) {
        finish("SimBrief flight plan reloaded.")
        return
      }
      const to = (field(latest.atc, "callsign") || flightNumber(latest)).toUpperCase()
      const id = dispatchId(latest)
      if (!id || !validCallsign(to)) {
        finish("Flight plan reloaded. Automatic loadsheet skipped: no dispatch ID or valid aircraft callsign.", true)
        return
      }
      const network = flightNetwork(id)
      if (!network) {
        finish("Flight plan reloaded. Automatic loadsheet skipped: choose the pilot's IVAO or VATSIM network in Flight Folder, then send it manually.")
        return
      }
      const sentKey = `ijv-efb-loadsheet:${JSON.stringify([config.pilotCallsign, id, to, network])}`
      function alreadySent() {
        try { return localStorage.getItem(sentKey) === "1" } catch { return false }
      }
      if (alreadySent()) {
        finish(`Flight plan reloaded. Planned loadsheet already sent to ${to}.`)
        return
      }

      setStartup({ text: `Flight plan reloaded. Planned loadsheet will be sent to ${to} in 30 seconds.`, sending: true })
      timer = setTimeout(async () => {
        async function send() {
          signal.throwIfAborted()
          if (alreadySent()) return finish(`Planned loadsheet already sent to ${to}.`)
          if (flightNetwork(id) !== network) return finish("Network changed before the planned loadsheet was sent. Check ACARS and send it manually on the selected network.")
          setStartup({ text: `Sending planned loadsheet to ${to}…`, sending: true })
          await sendTelex(to, loadsheetTelex(latest), { signal, network })
          try { localStorage.setItem(sentKey, "1") } catch {}
          finish(`Hoppie accepted the planned loadsheet for ${to}.`)
        }
        try {
          if (navigator.locks) await navigator.locks.request(sentKey, { signal }, send)
          else await send()
        } catch (error) {
          finish(`Loadsheet send failed: ${error.name === "TimeoutError" ? "request timed out" : error.message} Check ACARS before sending manually.`, true)
        }
      }, 30000)
    }
    reload()
    return () => {
      window.removeEventListener("pagehide", abort)
      abort()
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  function cancelStartup() {
    startupAbort.current?.()
    setStartup(null)
  }

  function activateFlight(imported, savedManifest) {
    let customFoo = ""
    try { customFoo = localStorage.getItem(fooNameKey) || "" } catch {}
    const dispatch = withFooName(imported, customFoo)
    const plannedAirports = flightAirports(dispatch)
    const departure = plannedAirports[0]?.code || ""
    setFlight(dispatch)
    setNavlogEntries(loadNavlogEntries(localStorage, navlogKey, dispatchId(dispatch)))
    setWeatherAirport(departure)
    setChartAirport(departure)
    setChartMode("ijv")
    const passengerCount = Number.parseInt(field(dispatch.general, "passengers"), 10)
    const rows = Array.isArray(savedManifest) ? savedManifest :
      generateManifest(config.pilotName, Number.isFinite(passengerCount) ? Math.min(passengerCount, 1000) : 124, field(dispatch.aircraft, "equip_category") || "M")
    setManifest(rows)
    saveDispatch(localStorage, dispatchKey, dispatch, rows)
  }

  function openAirportWeather(code) {
    setWeatherAirport(code)
    navigate("weather")
  }

  function openAirportCharts(code) {
    setChartAirport(code)
    setChartMode("ijv")
    navigate("charts")
  }

  return <>
    <Toolbar active={active} flight={flight} goBack={goBack} accountOpen={accountOpen} setAccountOpen={setAccountOpen} setMenuOpen={setMenuOpen} menuOpen={menuOpen} />
    <main className={active === "home" ? "workspace home-workspace with-sidebar" : "workspace with-sidebar"}>
      {startup && active !== "acars" && <p className={`panel mb-3 px-4 py-3 text-sm ${startup.error ? "text-destructive" : "secondary-copy"}`} role="status">{startup.text}</p>}
      <div hidden={active !== "home"}><Home flight={flight} entries={navlogEntries} liveProgress={active === "home" && config.liveProgress} navigate={navigate} openFlightView={openFlightView} openWeather={openAirportWeather}
        hasSimbrief={Boolean(config.simbriefId)} /></div>
      <div hidden={active !== "flight"}><FlightFolder flight={flight} setFlight={activateFlight} airports={airports} simbriefId={config.simbriefId} acars={config.acars}
        onManualImport={cancelStartup} autoLoadsheetPending={Boolean(startup?.sending)} bookingLoading={Boolean(startup?.loading)}
        openWeather={openAirportWeather} openCharts={openAirportCharts} view={flightView} setView={setFlightView} openAipAvailable={config.openAipAvailable}
        navlogEntries={navlogEntries} updateNavlogEntry={updateNavlogEntry} /></div>
      <div hidden={active !== "navlog"}>{flight && <Navlog key={dispatchId(flight)} flight={flight} airports={airports} entries={navlogEntries} updateEntry={updateNavlogEntry} />}</div>
      <div hidden={active !== "weather"}><Weather airport={weatherAirport} setAirport={setWeatherAirport} flightAirports={airports} /></div>
      <div hidden={active !== "charts"}><Charts catalog={config.charts} airport={chartAirport} setAirport={setChartAirport}
        airports={airports} mode={chartMode} setMode={setChartMode} /></div>
      {active === "map" && <div><FlightMap flight={flight} airports={airports} openAipAvailable={config.openAipAvailable} /></div>}
      <div hidden={active !== "performance"}><Performance flight={flight} /></div>
      <div hidden={active !== "checklists"}><Checklists catalog={config.checklists} aircraft={flightAircraft(flight)} /></div>
      <div hidden={active !== "notes"}><Notes /></div>
      <div hidden={active !== "notams"}><Notams flight={flight} read={navlogEntries.notams} markRead={(key, read) => updateNavlogEntry("notams", { [key]: read })} /></div>
      <div hidden={active !== "winds"}><WindMatrix flight={flight} /></div>
      <div hidden={active !== "fuel"}>{flight && <FuelMonitoring flight={flight} entries={navlogEntries} openEntry={openNavlogEntry} />}</div>
      {active === "diversion" && flight && <div><Diversion flight={flight} airports={airports} entries={navlogEntries} openAipAvailable={config.openAipAvailable} /></div>}
      <div hidden={active !== "manifest"}><Manifest flight={flight} rows={manifest} /></div>
      {active === "roster" && <div><Roster /></div>}
      {active === "statistics" && <div><Statistics /></div>}
      {active === "logbook" && <div><Logbook /></div>}
      {active === "profile" && <div><Profile config={config} /></div>}
      {active === "settings" && <div><Settings /></div>}
      {active === "taxi" && <div><TaxiOverspeed /></div>}
      {config.acars && <div hidden={active !== "acars"}><Acars showInbox={active === "acars" && config.acarsInboxConfigured} /></div>}
    </main>
    <Dock active={active} flightView={flightView} hasFlight={Boolean(flight)} navigate={navigate} openFlightView={openFlightView} open={menuOpen} onClose={() => setMenuOpen(false)} />
  </>
}

createRoot(document.getElementById("root")).render(<App />)
