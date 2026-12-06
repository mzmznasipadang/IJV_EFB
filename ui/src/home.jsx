import {
  BookOpen, Calculator, CalendarDays, ChartColumnIncreasing, ClipboardCheck,
  Clock, CloudSun, Database, Droplet, ExternalLink, FileText, Fuel, Gauge, LifeBuoy, Map,
  NotebookPen, Plane, Radio, Settings, Shield, TriangleAlert, UserCircle, Users, Wind,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { BriefingDashboard } from "./dashboard"
import { flightAircraft } from "./dispatch"

function LauncherGroup({ title, items }) {
  return <section className="launcher-group panel">
    <h2>{title}</h2>
    <div className="launcher-grid">
      {items.map(({ label, Icon, open, href, note }) => {
        const content = <><Icon aria-hidden="true" /><span>{label}</span>
          {note && <span className="launcher-note">{note}</span>}
          {href && <><ExternalLink className="launcher-external" aria-hidden="true" /><span className="sr-only"> (opens in new tab)</span></>}</>
        return href ? <Button key={label} asChild variant="outline" className="launcher-tile">
          <a href={href} target="_blank" rel="noopener noreferrer">{content}</a>
        </Button> : <Button key={label} variant="outline" className="launcher-tile"
          aria-disabled={note ? "true" : undefined} onClick={note ? undefined : open}>{content}</Button>
      })}
    </div>
  </section>
}

export function Home({ flight, entries = {}, acars, liveProgress, navigate, openFlightView, openWeather, hasSimbrief }) {
  const aircraft = flightAircraft(flight)
  const isAirbus = /^A[23][0-9]|^BCS[13]/i.test(aircraft || "")
  const isBoeing = /^B[0-9]/i.test(aircraft || "") && !isAirbus
  const requiresFlight = flight ? undefined : "Needs a dispatch"
  const openPerformance = () => navigate("performance")

  return <div className="home">
    <h1 className="home-wordmark">
      <span className="sr-only">IJV EFB</span>
      <span aria-hidden="true" className="home-logo" style={{ "--wordmark-image": "url('/image_0.png')" }} />
    </h1>
    {flight ? <BriefingDashboard flight={flight} entries={entries} liveProgress={liveProgress} navigate={navigate} openFlightView={openFlightView} openWeather={openWeather} /> :
      <section className="flight-status panel" aria-label="Current flight status">
        <div className="flex min-w-0 items-center gap-4">
          <div className="status-icon"><Plane aria-hidden="true" /></div>
          <div className="min-w-0">
            <p className="status-label">Current status</p>
            <h2>No flight loaded</h2>
          </div>
        </div>
        <div className="status-actions">
          <Button className="min-h-11" onClick={() => navigate("flight")}>{hasSimbrief ? "Import dispatch" : "Load vAMSYS booking"}</Button>
        </div>
      </section>}
    <LauncherGroup title="Flight Briefing" items={[
      { label: "OFP", Icon: FileText, open: () => openFlightView("ofp"), note: requiresFlight },
      { label: "Navlog", Icon: Map, open: () => navigate("navlog"), note: requiresFlight },
      { label: "Wind Matrix", Icon: Wind, open: () => navigate("winds"), note: requiresFlight },
      { label: "Diversion", Icon: LifeBuoy, open: () => navigate("diversion"), note: requiresFlight },
      { label: "Fuel Monitoring", Icon: Fuel, open: () => navigate("fuel"), note: requiresFlight },
      { label: "NOTAMs", Icon: TriangleAlert, open: () => navigate("notams"), note: requiresFlight },
      { label: "Weather", Icon: CloudSun, open: () => navigate("weather") },
      ...(acars ? [{ label: "ACARS", Icon: Radio, open: () => navigate("acars") }] : []),
    ]} />
    <LauncherGroup title="Performance & Operations" items={[
      { label: "Fuel Req", Icon: Droplet, note: "Coming soon" },
      { label: flight && !isAirbus && !isBoeing ? "Performance" : "Airbus Perf", Icon: Calculator,
        open: openPerformance, note: requiresFlight || (isBoeing ? "Not for Boeing" : undefined) },
      { label: "Boeing Perf", Icon: Calculator, open: openPerformance,
        note: requiresFlight || (!isBoeing ? "Boeing only" : undefined) },
      { label: "NOTOC", Icon: ClipboardCheck, note: "Coming soon" },
      { label: "Manifest", Icon: Users, open: () => navigate("manifest"), note: requiresFlight },
      { label: "Delay Codes", Icon: Clock, note: "Coming soon" },
      { label: "Checklists", Icon: ClipboardCheck, open: () => navigate("checklists") },
      { label: "Notes", Icon: NotebookPen, open: () => navigate("notes") },
      { label: "Air Safety Report", Icon: Shield, note: "Coming soon" },
    ]} />
    <LauncherGroup title="Systems & Charts" items={[
      { label: "Roster", Icon: CalendarDays, open: () => navigate("roster") },
      { label: "Statistics", Icon: ChartColumnIncreasing, open: () => navigate("statistics") },
      { label: "Logbook", Icon: BookOpen, open: () => navigate("logbook") },
      { label: "Map", Icon: Map, open: () => navigate("map") },
      { label: "vAMSYS", Icon: Database, href: "https://vamsys.io/phoenix/flight-center/booking" },
      { label: "Taxi Overspeed", Icon: Gauge, open: () => navigate("taxi") },
      { label: "Profile", Icon: UserCircle, open: () => navigate("profile") },
      { label: "Settings", Icon: Settings, open: () => navigate("settings") },
    ]} />
    <footer className="home-footer">
      <p><TriangleAlert aria-hidden="true" />For flight simulation use only. Not for real-world navigation or flight operations.</p>
      <small>© {new Date().getUTCFullYear()} Indonesia Journey Virtual</small>
    </footer>
  </div>
}
