import { useEffect, useState } from "react"
import { ArrowDownToLine, ArrowRight, CircleAlert, CloudLightning, FileCheck, Radio, Send, CloudSun, ExternalLink, FileText, FileType, FolderOpen, Map, Plane, ScrollText, TriangleAlert, UploadCloud } from "lucide-react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Skeleton } from "@/components/ui/skeleton"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { flightNetwork, saveFlightNetwork, sendTelex, validCallsign } from "./acars"
import { NetworkSelect } from "./acars-page"
import { hasLoadsheetActuals, loadsheetText, loadsheetTelex } from "./loadsheet"
import { OfpDocument, PilotEntries } from "./ofp"
import { briefingText, cfpText, releaseText } from "./ofp-text"
import { PageBanner } from "./page-banner"
import { FlightWeather, Release } from "./release"
import { Notams } from "./tools"
import { dispatchId, dispatchPdfUrl, dispatchTiming, enrouteDuration, field, flightAircraft, flightNumber, importDispatch, importVamsysDispatch, newDispatchTelex, notamTelex, ofpTelex, oooiTimes, routeSigmets, sigmetId, sigmetTelex } from "./dispatch"

// Tabs of the OFP (as on the IJV EFB /ofp/ page) that show the pilot entries checklist
export const ofpViews = ["brief-text", "release", "ofp", "notams", "weather"]

function utc(value, includeDate = false) {
  if (!value) return "—"
  const date = new Date(Number(value) * 1000)
  if (!Number.isFinite(date.valueOf())) return "—"
  const iso = date.toISOString()
  return (includeDate ? iso.slice(0, 10) + " " : "") + iso.slice(11, 16) + "Z"
}

function ExternalButton({ href, children, variant = "outline" }) {
  return <Button className="touch-control" variant={variant} asChild><a href={href} target="_blank" rel="noopener noreferrer">{children}<ExternalLink /></a></Button>
}

function ImportForm({ username, setUsername, onImport, busy, error, hasFlight, canLoadBooking }) {
  return <form className="panel p-5 sm:p-6" onSubmit={onImport}>
    <h2 className="section-title flex items-center gap-2"><UploadCloud className="size-5 text-primary" />Import dispatch</h2>
    {canLoadBooking && <div className="mt-4">
      <Button className="touch-control" type="button" disabled={busy} onClick={event => onImport(event, true)}>
        <ArrowDownToLine />{busy ? "Importing…" : "Load vAMSYS booking"}
      </Button>
      <p className="secondary-copy mt-2">Or enter a SimBrief username or ID to import directly.</p>
    </div>}
    <div className="mt-4 flex flex-wrap items-end gap-3">
      <div className="min-w-0 grow basis-44">
        <Label className="mb-2" htmlFor="dispatch-username">SimBrief username or ID</Label>
        <Input id="dispatch-username" autoComplete="username" className="touch-control bg-muted"
          value={username} onChange={event => setUsername(event.target.value)} required />
      </div>
      <Button className="touch-control" variant={canLoadBooking ? "outline" : "default"} disabled={busy || !username.trim()} type="submit">
        <ArrowDownToLine />{busy ? "Importing…" : hasFlight ? "Update dispatch" : "Import flight"}
      </Button>
    </div>
    {error && <Alert className="mt-4" variant="destructive"><CircleAlert /><AlertTitle>Dispatch unavailable</AlertTitle><AlertDescription>{error}</AlertDescription></Alert>}
  </form>
}

async function weatherTelex(airports) {
  const lines = await Promise.all(airports.map(async ({ code }) => {
    const get = type => fetch(`/ops/index.php?${new URLSearchParams({ proxy_weather: "1", type, icao: code })}`, { signal: AbortSignal.timeout(20000) })
      .then(response => {
        if (!response.ok) throw new Error(`Weather for ${code} is temporarily unavailable.`)
        return response.json()
      }).then(rows => rows?.[0])
    const [metar, taf] = await Promise.all([get("metar"), get("taf")])
    return [metar?.rawOb || `${code} METAR NIL`, taf?.rawTAF || `${code} TAF NIL`].join(" ")
  }))
  return `IJV OPS WX ${lines.join(" ")}`.slice(0, 1500)
}

function Loadsheet({ flight, release, send, ready, busy, autoPending }) {
  const [showActuals, setShowActuals] = useState(false)
  const actualsAvailable = hasLoadsheetActuals(release)
  const actual = actualsAvailable && showActuals
  const text = loadsheetText(flight, actual ? release : undefined)
  const label = actual ? "Crew loadsheet" : "Planned loadsheet"
  return <section className="border-t border-border px-4 py-4" aria-label="Loadsheet">
    <h3 className="section-title">Loadsheet</h3>
    <div className="mt-3 flex flex-wrap items-start gap-x-6 gap-y-4">
      <pre className="max-w-full overflow-x-auto rounded-md border border-border bg-muted px-4 py-3 font-mono text-sm leading-relaxed text-foreground">{text}</pre>
      <div className="min-w-0 space-y-3">
        {actualsAvailable && <Button className="touch-control" variant="outline" onClick={() => setShowActuals(!actual)}>
          {actual ? "Preview planned weights" : "Preview crew weights"}
        </Button>}
        {send && <div>
          <Button className="touch-control" variant="outline" disabled={!ready || autoPending}
            onClick={() => send(label, () => loadsheetTelex(flight, actual ? release : undefined))}>
            <Send />{busy === label ? "Sending…" : `Send ${label.toLowerCase()}`}
          </Button>
        </div>}
        <p className="secondary-copy max-w-xs text-xs">{actualsAvailable
          ? "Crew loadsheets include entered ZFW, TOW, and ramp fuel. Landing weight is still estimated."
          : "Enter ZFW, TOW, and ramp fuel in Dispatch Release to preview crew weights."}</p>
        <p className="secondary-copy max-w-xs text-xs">TOB and %MAC are unavailable in the imported dispatch.</p>
      </div>
    </div>
  </section>
}

function DispatchLoadsheet({ flight, release }) {
  return <div className="panel order-4 min-w-0 overflow-hidden lg:col-span-2"><Loadsheet flight={flight} release={release} /></div>
}

// shortcut: SIGWX checks only run while this EFB tab is open; move them into the poller if crews need them with the tab closed
const sigwxInterval = 10 * 60 * 1000

function AcarsPanel({ flight, airports, release, autoLoadsheetPending }) {
  const flightKey = dispatchId(flight)
  const [network, setNetwork] = useState(() => flightNetwork(flightKey))
  const storageKey = `ijv-efb-sigwx:${flightKey}:${network}`
  const [typedCallsign, setTypedCallsign] = useState(() => (field(flight.atc, "callsign") || flightNumber(flight) || "").toUpperCase())
  const [callsign, setCallsign] = useState(typedCallsign) // the callsign telexes go to, settled 1.5 s after typing stops
  useEffect(() => {
    const timer = setTimeout(() => setCallsign(typedCallsign), 1500)
    return () => clearTimeout(timer)
  }, [typedCallsign])
  const [watching, setWatching] = useState(true)
  const [hits, setHits] = useState([])
  const [log, setLog] = useState([])
  const [status, setStatus] = useState("")
  const [busy, setBusy] = useState("")

  async function send(label, build) {
    setBusy(label)
    try {
      await sendTelex(callsign, await build(), { network })
      setStatus(`Hoppie accepted ${label.toLowerCase()} for ${callsign} · ${new Date().toISOString().slice(11, 16)}Z`)
    } catch (error) {
      setStatus(error.name === "TimeoutError" ? "Request timed out." : error.message)
    } finally {
      setBusy("")
    }
  }

  async function check(resend = false) {
    if (!network) return
    try {
      const response = await fetch("/ops/index.php?sigmets=1", { signal: AbortSignal.timeout(20000) })
      if (!response.ok) throw new Error("SIGMET feed unavailable.")
      const found = routeSigmets(flight, await response.json())
      setHits(found)
      let pending = []
      async function sendPending() {
        const sent = new Set(JSON.parse(localStorage.getItem(storageKey) || "[]"))
        pending = found.filter(sigmet => resend || !sent.has(sigmetId(sigmet)))
        for (const sigmet of pending) {
          await sendTelex(callsign, sigmetTelex(sigmet), { network })
          sent.add(sigmetId(sigmet))
          localStorage.setItem(storageKey, JSON.stringify([...sent]))
        }
      }
      if (navigator.locks) await navigator.locks.request(storageKey, sendPending)
      else await sendPending()
      setStatus(`${found.length} SIGMET${found.length === 1 ? "" : "s"} on route, ${pending.length} sent · checked ${new Date().toISOString().slice(11, 16)}Z`)
    } catch (error) {
      setStatus(error.name === "TimeoutError" ? "Request timed out." : error.message)
    }
  }

  useEffect(() => {
    if (!network || !watching || !validCallsign(callsign)) return
    check()
    const timer = setInterval(check, sigwxInterval)
    return () => clearInterval(timer)
  }, [watching, callsign, flight, network]) // eslint-disable-line react-hooks/exhaustive-deps

  // Tell the crew once per dispatch that a new OFP was issued
  useEffect(() => {
    const noticeKey = `ijv-efb-dispatch-notice:${flightKey}`
    if (!network || !validCallsign(callsign) || localStorage.getItem(noticeKey)) return
    async function sendNotice() {
      if (localStorage.getItem(noticeKey)) return
      await sendTelex(callsign, newDispatchTelex(flight), { network })
      localStorage.setItem(noticeKey, "1")
    }
    ;(navigator.locks ? navigator.locks.request(noticeKey, sendNotice) : sendNotice()).catch(() => {})
  }, [callsign, flight, flightKey, network])

  // ACARS log written by the IJVOPS poller (downlinks) and by uplinks
  useEffect(() => {
    if (!network || !validCallsign(callsign)) { setLog([]); return }
    const load = () => fetch(`/ops/index.php?${new URLSearchParams({ hoppie: "1", callsign, network })}`, { signal: AbortSignal.timeout(20000) })
      .then(response => response.ok ? response.json() : []).then(entries => setLog(Array.isArray(entries) ? entries : [])).catch(() => {})
    load()
    const timer = setInterval(load, 60000)
    return () => clearInterval(timer)
  }, [callsign, network])

  const since = Number(field(flight.params, "time_generated")) || 0
  const flightLog = log.filter(entry => entry.time >= since)
  const oooi = oooiTimes(flightLog)
  const ready = Boolean(network) && validCallsign(callsign) && callsign === typedCallsign && !busy
  const uplinks = [
    ["Weather", () => weatherTelex(airports)],
    ["OFP summary", () => ofpTelex(flight)],
    ["NOTAM digest", () => notamTelex(flight)],
  ]

  return <section className="panel order-4 min-w-0 overflow-hidden lg:col-span-2" aria-label="Hoppie ACARS">
    <h2 className="section-title section-bar"><Radio className="size-4 text-data-accent" />Hoppie ACARS</h2>
    <div className="flex flex-wrap items-end gap-3 px-4 py-3">
      <div className="min-w-0 basis-40">
        <Label className="mb-2" htmlFor="acars-callsign">ACARS callsign</Label>
        <Input id="acars-callsign" className="touch-control bg-muted font-mono" maxLength={8} value={typedCallsign}
          onChange={event => setTypedCallsign(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))} />
      </div>
      <NetworkSelect id="acars-network" value={network} onChange={value => { setNetwork(value); saveFlightNetwork(flightKey, value); setStatus("") }} />
      <Button className="touch-control" variant={watching ? "secondary" : "outline"} onClick={() => setWatching(!watching)} aria-pressed={watching}>
        <CloudLightning />{watching ? "SIGWX watch on" : "SIGWX watch paused"}
      </Button>
      <Button className="touch-control" variant="outline" onClick={() => check(true)} disabled={!ready}><Send />Send SIGWX</Button>
      {uplinks.map(([label, build]) => <Button key={label} className="touch-control" variant="outline" onClick={() => send(label, build)} disabled={!ready}>
        <Send />{busy === label ? "Sending…" : label}
      </Button>)}
    </div>
    <p className="secondary-copy px-4 pb-2 text-xs" role="status">{status || (network ? "Use the callsign you logged on to Hoppie in the aircraft. SIGWX is checked every 10 minutes while this tab is open. Send \"WX WIII\" to IJVOPS from the aircraft for METAR/TAF." : "Choose the network used by this pilot's aircraft before sending ACARS messages or starting SIGWX watch.")}</p>
    <Loadsheet flight={flight} release={release} send={send} ready={ready} busy={busy} autoPending={autoLoadsheetPending} />
    <dl className="grid grid-cols-4 gap-px border-t bg-border">
      {["OUT", "OFF", "ON", "IN"].map(event => <div key={event} className="bg-card px-4 py-2">
        <dt className="text-xs font-medium text-muted-foreground">{event}</dt>
        <dd className="font-mono text-sm font-semibold">{oooi[event] ? `${oooi[event]}Z` : "—"}</dd>
      </div>)}
    </dl>
    {hits.length > 0 && <ul className="divide-y border-t" aria-label="SIGMETs on route">
      {hits.map(sigmet => <li key={sigmetId(sigmet)} className="px-4 py-2 font-mono text-xs">{sigmetTelex(sigmet)}</li>)}
    </ul>}
    {flightLog.length > 0 && <ol className="max-h-64 divide-y overflow-y-auto border-t" aria-label="ACARS messages">
      {flightLog.slice().reverse().map((entry, index) => <li key={index} className="flex gap-3 px-4 py-2 font-mono text-xs">
        <span className="shrink-0 text-muted-foreground">{new Date(entry.time * 1000).toISOString().slice(11, 16)}Z {entry.dir === "up" ? "▲" : "▼"} {entry.type}</span>
        <span className="min-w-0 whitespace-pre-wrap break-words">{entry.text}</span>
      </li>)}
    </ol>}
  </section>
}

export function FlightFolder({ flight, setFlight, airports, openWeather, openCharts, view, setView, simbriefId, acars, openAipAvailable, navlogEntries, updateNavlogEntry, onManualImport, autoLoadsheetPending, bookingLoading }) {
  const [username, setUsername] = useState(simbriefId || "")
  const [dispatchUsername, setDispatchUsername] = useState(simbriefId || "")
  const [importOpen, setImportOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [pdfBusy, setPdfBusy] = useState(false)
  const [pdfError, setPdfError] = useState("")

  async function onImport(event, fromVamsys = false) {
    event.preventDefault()
    if ((!fromVamsys && !username.trim()) || busy || bookingLoading) return
    onManualImport()
    setBusy(true)
    setError("")
    try {
      const importedUsername = username.trim()
      const deadline = AbortSignal.timeout(25000)
      setFlight(fromVamsys ? await importVamsysDispatch(deadline) : await importDispatch(importedUsername, deadline))
      setDispatchUsername(fromVamsys ? "" : importedUsername)
      setImportOpen(false)
      setPdfError("")
      setView("briefing")
    } catch (error) {
      setError(error.name === "TimeoutError" ? "The dispatch request timed out. Try again." : error.message)
    } finally {
      setBusy(false)
    }
  }

  const [pdf, setPdf] = useState(null) // { flight, url } so a new import never shows the previous PDF

  useEffect(() => () => { if (pdf) URL.revokeObjectURL(pdf.url) }, [pdf])

  async function loadPDF() {
    if (pdf?.flight === flight) return pdf.url
    setPdfBusy(true)
    setPdfError("")
    try {
      const response = await fetch("/ops/generate_pdf.php", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(flight),
        signal: AbortSignal.timeout(45000),
      })
      if (!response.ok || !response.headers.get("content-type")?.includes("application/pdf")) {
        throw new Error("PDF unavailable")
      }
      const url = URL.createObjectURL(await response.blob())
      setPdf({ flight, url })
      return url
    } catch {
      setPdfError("The built-in PDF generator could not export this dispatch.")
      return null
    } finally {
      setPdfBusy(false)
    }
  }

  useEffect(() => {
    if (view === "pdf" && flight && pdf?.flight !== flight && !pdfBusy && !pdfError) loadPDF()
  }, [view, flight]) // eslint-disable-line react-hooks/exhaustive-deps

  async function downloadPDF() {
    const url = await loadPDF()
    if (!url) return
    const link = document.createElement("a")
    link.href = url
    link.download = `${flightNumber(flight) || "SimBrief"}_Briefing.pdf`
    link.click()
  }

  function openReleaseEntry(id) {
    setView("release")
    setTimeout(() => {
      const target = document.getElementById(id) ?? document.getElementById("release-signoff")
      target?.scrollIntoView({ block: "center" })
      target?.focus?.({ preventScroll: true })
      target?.classList.remove("entry-flash")
      void target?.offsetWidth
      target?.classList.add("entry-flash")
    })
  }

  const origin = field(flight?.origin, "icao_code")
  const destination = field(flight?.destination, "icao_code")
  const fuel = field(flight?.fuel, "plan_ramp")
  const units = field(flight?.params, "units")
  const timing = dispatchTiming(flight)
  const pdfUrl = dispatchPdfUrl(flight)
  const customPdfAvailable = /^(kgs?|lbs?)$/i.test(units ?? "")
  const alternates = airports.filter(item => item.role === "Alternate").map(item => item.code)
  const blockFuel = fuel != null && fuel !== "" && Number.isFinite(Number(fuel))
    ? new Intl.NumberFormat().format(Number(fuel)) + (units ? " " + units : "") : "—"

  return <div className="space-y-5">
    <PageBanner icon={FolderOpen} title="Flight Folder">
      <ExternalButton href="https://vamsys.io/phoenix/flight-center/booking">vAMSYS booking</ExternalButton>
      {flight && <Button className="touch-control" variant="secondary" onClick={() => setImportOpen(!importOpen)}><ArrowDownToLine />Import dispatch</Button>}
    </PageBanner>
    {(!flight || importOpen) && <ImportForm {...{ username, setUsername, onImport, error }} busy={busy || bookingLoading} hasFlight={Boolean(flight)} canLoadBooking={!simbriefId} />}
    {!flight ? <>
      <section className="panel grid items-center gap-5 p-6 sm:grid-cols-[auto_1fr] sm:p-8" aria-busy={busy || bookingLoading}>
        <div className="flex size-14 items-center justify-center rounded-lg bg-accent text-primary"><Plane className="size-6" /></div>
        <div>
          <h2 className="section-title">No active flight</h2>
          <p className="secondary-copy mt-1">{simbriefId ? "Import a SimBrief dispatch" : "Load your active vAMSYS booking"} to view the route, airport weather, and charts.</p>
          {busy || bookingLoading ? <Skeleton className="mt-4 h-9 w-full max-w-56" /> :
            <div className="mt-4"><ExternalButton href="https://dispatch.simbrief.com">Open SimBrief</ExternalButton></div>}
        </div>
      </section>
    </> : <Tabs value={view} onValueChange={setView}>
      {flight.bookingOnly && <p className="panel secondary-copy p-4" role="status">Showing your vAMSYS booking. Link an OFP in vAMSYS to load the navlog, NOTAMs, and loadsheet.</p>}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <TabsList className="module-tabs h-auto! max-w-full flex-wrap">
          <TabsTrigger className="px-4" value="briefing"><FolderOpen />Flight</TabsTrigger>
          <TabsTrigger className="px-4" value="brief-text"><ScrollText />Briefing Text</TabsTrigger>
          <TabsTrigger className="px-4" value="release"><FileCheck />Dispatch Release</TabsTrigger>
          <TabsTrigger className="px-4" value="ofp"><FileText />Flight Plan (CFP)</TabsTrigger>
          <TabsTrigger className="px-4" value="notams"><TriangleAlert />NOTAM</TabsTrigger>
          <TabsTrigger className="px-4" value="weather"><CloudSun />Weather</TabsTrigger>
          {customPdfAvailable && <TabsTrigger className="px-4" value="pdf"><FileType />IJV PDF</TabsTrigger>}
        </TabsList>
        <div className="flex flex-wrap gap-2">
          {customPdfAvailable && <Button className="touch-control" variant="outline" onClick={downloadPDF} disabled={pdfBusy}>
            <ArrowDownToLine />{pdfBusy ? "Preparing PDF…" : "Download IJV PDF"}
          </Button>}
          {pdfUrl ? <ExternalButton href={pdfUrl}>SimBrief PDF</ExternalButton> : !customPdfAvailable && !flight.bookingOnly &&
            <ExternalButton href="https://dispatch.simbrief.com/">Get PDF in SimBrief</ExternalButton>}
        </div>
      </div>
      {pdfError && <Alert className="mt-3" variant="destructive"><CircleAlert /><AlertTitle>{pdfError}</AlertTitle>
        {dispatchUsername && <AlertDescription><a className="underline" target="_blank" rel="noopener noreferrer" href={`https://createijvefb.streamlit.app/?${new URLSearchParams({ username: dispatchUsername })}`}>Open the IJV PDF generator</a></AlertDescription>}
      </Alert>}
      <TabsContent forceMount className="mt-3 data-[state=inactive]:hidden" value="briefing">
        <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(14rem,17.5rem)]">
          <section className="order-1 min-w-0 overflow-hidden rounded-sm border border-route-rule bg-route text-route-foreground lg:col-start-1 lg:row-start-1" aria-label="Flight summary">
            <div className="flex items-center gap-2 border-b border-route-rule px-4 py-3 sm:px-5">
              <Plane className="size-4 text-route-muted" /><h2 className="section-title">Flight route</h2>
            </div>
            <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-start gap-3 px-4 py-5 sm:px-5 sm:py-6">
              {[[origin, flight.origin, "Departure", "ETD", timing.etd], [destination, flight.destination, "Destination", "ETA", timing.eta]].map(([code, airport, role, label, time], index) =>
                <div key={role} className={index === 1 ? "col-start-3 row-start-1 text-right" : ""}>
                  <p className="text-xs font-medium text-route-muted">{role}</p>
                  <p className="mt-1 font-mono text-3xl font-semibold tracking-tight sm:text-4xl">{code}</p>
                  <p className="mt-1 text-sm leading-snug text-route-muted">{field(airport, "name")}</p>
                  <p className="mt-2 font-mono text-sm text-route-foreground">{label} {utc(time)}</p>
                </div>)}
              <div className="col-start-2 row-start-1 mt-7 flex items-center gap-1.5 text-route-muted sm:gap-2" aria-hidden="true">
                <span className="hidden h-px w-8 bg-route-muted/60 sm:block xl:w-16" /><ArrowRight className="size-5" /><span className="hidden h-px w-8 bg-route-muted/60 sm:block xl:w-16" />
              </div>
            </div>
            <dl className="border-t border-route-rule bg-black/10 px-4 py-3 sm:px-5">
              <div className="flex flex-wrap gap-x-3 gap-y-1"><dt className="text-xs font-medium text-route-muted">Route</dt><dd className="min-w-0 break-words font-mono text-xs text-route-foreground">{field(flight.general, "route") || "—"}</dd></div>
            </dl>
          </section>
          <section className="panel order-2 min-w-0 overflow-hidden lg:col-start-2 lg:row-span-2 lg:row-start-1" aria-label="Dispatch details">
            <h2 className="section-title section-bar"><FileText className="size-4 text-data-accent" />Dispatch details</h2>
            <dl className="grid grid-cols-2 gap-px bg-border lg:grid-cols-1">
              <div className="min-w-0 bg-card px-4 py-3"><dt className="text-xs font-medium text-muted-foreground">Flight</dt><dd className="mt-1 flex flex-wrap items-center gap-2 text-sm font-semibold"><span className="font-mono">{flightNumber(flight) || "—"}</span>{flightAircraft(flight) && <Badge variant="secondary">{flightAircraft(flight)}</Badge>}</dd></div>
              <div className="min-w-0 bg-card px-4 py-3"><dt className="text-xs font-medium text-muted-foreground">Dispatch time</dt><dd className="mt-1 break-words font-mono text-sm"><time>{utc(field(flight.params, "time_generated"), true)}</time></dd></div>
              <div className="min-w-0 bg-card px-4 py-3"><dt className="text-xs font-medium text-muted-foreground">Block fuel</dt><dd className="mt-1 font-mono text-sm font-semibold text-data-accent">{blockFuel}</dd></div>
              <div className="min-w-0 bg-card px-4 py-3"><dt className="text-xs font-medium text-muted-foreground">ETE (airborne)</dt><dd className="mt-1 font-mono text-sm font-semibold">{enrouteDuration(timing.ete) ?? "—"}</dd></div>
              <div className="min-w-0 bg-card px-4 py-3"><dt className="text-xs font-medium text-muted-foreground">Alternates</dt><dd className="mt-1 break-words font-mono text-sm font-semibold">{alternates.join(" / ") || "—"}</dd></div>
            </dl>
          </section>
          <section className="panel order-3 min-w-0 overflow-hidden lg:col-start-1 lg:row-start-2">
            <h2 className="section-title section-bar"><Map className="size-4 text-data-accent" />Airport briefing</h2>
            <ul className="divide-y">
              {airports.map(({ code, role }) => <li key={code} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
                <div className="flex min-w-0 items-center gap-3"><span className="font-mono font-semibold text-data-accent">{code}</span><span className="text-sm text-muted-foreground">{role}</span></div>
                <div className="flex gap-2">
                  <Button className="touch-control" variant="outline" onClick={() => openWeather(code)} aria-label={`Weather for ${code}`}><CloudSun />Weather</Button>
                  <Button className="touch-control" variant="outline" onClick={() => openCharts(code)} aria-label={`Charts for ${code}`}><Map />Charts</Button>
                </div>
              </li>)}
            </ul>
          </section>
          {!flight.bookingOnly && (acars
            ? <AcarsPanel key={dispatchId(flight)} flight={flight} airports={airports} release={navlogEntries.release} autoLoadsheetPending={autoLoadsheetPending} />
            : <DispatchLoadsheet key={dispatchId(flight)} flight={flight} release={navlogEntries.release} />)}
        </div>
      </TabsContent>
      {ofpViews.includes(view) && <div className="mt-3"><PilotEntries release={navlogEntries.release} openEntry={openReleaseEntry} /></div>}
      <TabsContent className="mt-3" value="brief-text"><OfpDocument title="Briefing text">{briefingText(flight)}</OfpDocument></TabsContent>
      <TabsContent className="mt-3 space-y-4" value="release">
        <OfpDocument title="Dispatch release">{releaseText(flight, navlogEntries.release)}</OfpDocument>
        <Release key={dispatchId(flight)} flight={flight} entries={navlogEntries} updateEntry={updateNavlogEntry} />
      </TabsContent>
      <TabsContent className="mt-3" value="ofp"><OfpDocument title="Computerized flight plan">{cfpText(flight)}</OfpDocument></TabsContent>
      <TabsContent className="mt-3" value="notams"><Notams flight={flight} embedded read={navlogEntries.notams}
        markRead={(key, read) => updateNavlogEntry("notams", { [key]: read })} /></TabsContent>
      <TabsContent className="mt-3" value="weather"><FlightWeather flight={flight} /></TabsContent>
      {customPdfAvailable && <TabsContent className="mt-3" value="pdf">
        {pdf?.flight === flight ? <iframe className="viewer h-[min(80svh,60rem)]! bg-white" title="IJV briefing PDF" src={pdf.url} /> :
          pdfBusy ? <Skeleton className="viewer" /> :
          <Button className="touch-control" variant="outline" onClick={loadPDF}><FileType />Generate IJV PDF</Button>}
      </TabsContent>}
    </Tabs>}
  </div>
}
