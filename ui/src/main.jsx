import { useEffect, useMemo, useRef, useState } from "react"
import { createRoot } from "react-dom/client"
import { Charts, Checklists } from "./documents"
import { flightNetwork, sendTelex, validCallsign } from "./acars"
import { Acars } from "./acars-page"
import { dispatchId, field, flightAircraft, flightAirports, flightNumber, fooNameKey, importDispatch, importVamsysDispatch, loadDispatch, loadNavlogEntries, saveDispatch, saveNavlogEntries, withCrew, withFooName } from "./dispatch"
import { FlightFolder } from "./flight"
import { Home } from "./home"
import { loadsheetTelex } from "./loadsheet"
import { generateManifest } from "./manifest"
import { Diversion } from "./diversion.jsx"
import { FlightMap, FuelMonitoring, Navlog } from "./navlog"
import { Manifest, Notams, Notes, Performance, WindMatrix } from "./tools"
import { Logbook, Roster, Statistics } from "./records"
import { Weather } from "./weather"
import { Header } from "./header"
import { Profile } from "./profile"
import { Sidebar } from "./sidebar"
import { Settings } from "./settings"
import { TaxiOverspeed } from "./taxi"
import "@fontsource-variable/inter/wght.css"
import "./index.css"

const config = JSON.parse(document.getElementById("efb-config").textContent)
const dispatchKey = `ijv-efb-dispatch:${config.pilotCallsign}`
const navlogKey = `ijv-efb-navlog:${config.pilotCallsign}`
const collapsedKey = "ijv-efb-sidebar-collapsed"

function App() {
  const [pages, setPages] = useState(() => config.acars && /^\/acars\/?$/.test(location.pathname) ? ["home", "acars"] : ["home"])
  const active = pages.at(-1)
  const [menuOpen, setMenuOpen] = useState(false)
  const [collapsed, setCollapsed] = useState(() => {
    try { return localStorage.getItem(collapsedKey) === "1" } catch { return false }
  })

  function onMenu() {
    if (!matchMedia("(min-width: 768px)").matches) return setMenuOpen(true)
    const next = !collapsed
    setCollapsed(next)
    try { localStorage.setItem(collapsedKey, next ? "1" : "0") } catch {}
  }

  function signOut() {
    localStorage.removeItem(dispatchKey)
    localStorage.removeItem(navlogKey)
    fetch("/ops/index.php?logout=1", { method: "POST" }).finally(() => location.assign("/index.php"))
  }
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
    const dispatch = withCrew(withFooName(imported, customFoo), config.pilotName)
    const plannedAirports = flightAirports(dispatch)
    const departure = plannedAirports[0]?.code || ""
    setFlight(dispatch)
    setNavlogEntries(loadNavlogEntries(localStorage, navlogKey, dispatchId(dispatch)))
    setWeatherAirport(departure)
    setChartAirport(departure)
    setChartMode("ijv")
    const passengerCount = Number.parseInt(field(dispatch.general, "passengers"), 10)
    const rows = Array.isArray(savedManifest) ? savedManifest :
      generateManifest(config.pilotName, Number.isFinite(passengerCount) ? Math.min(passengerCount, 1000) : 124, field(dispatch.aircraft, "equip_category") || "M", field(dispatch.crew, "fo"))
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
    <Header active={active} flight={flight} flightView={flightView} goBack={goBack} onMenu={onMenu} menuOpen={menuOpen} navigate={navigate} openFlightView={openFlightView}
      notamRead={navlogEntries.notams} config={config} onSignOut={signOut} />
    <main className={`workspace with-sidebar${active === "home" ? " home-workspace" : ""}${collapsed ? " sidebar-collapsed" : ""}`}>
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
    <Sidebar active={active} flightView={flightView} hasFlight={Boolean(flight)} navigate={navigate} openFlightView={openFlightView} open={menuOpen} onClose={() => setMenuOpen(false)} collapsed={collapsed} acars={config.acars} />
  </>
}

createRoot(document.getElementById("root")).render(<App />)
