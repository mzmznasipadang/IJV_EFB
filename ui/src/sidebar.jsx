import { useEffect, useId, useRef, useState } from "react"
import {
  BookMarked, BookOpen, Calculator, CalendarDays, ChartColumnIncreasing, ChevronDown, ClipboardCheck, Clock as ClockIcon, CloudSun, Database, Droplet,
  ExternalLink, FileText, Fuel, Gauge, Globe, House, LifeBuoy, Map, NotebookPen, Plane, Radio, Settings as SettingsIcon, Shield, TriangleAlert,
  UserCircle, Users, Wind, X,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { ofpViews } from "./flight"

// Five top-level entries, Mission+ style. Group: [title, items, icon]; a null title is a single item.
// Item: [page, flight folder view, label, icon, needs a dispatch]; `soon` items are listed but unavailable, `href` items open vAMSYS.
export function navGroups(acars) {
  return [
    [null, [["home", null, "Home", House]]],
    ["Briefing", [
      ["flight", "ofp", "OFP", FileText, true],
      ["navlog", null, "Navlog", Map, true],
      ["winds", null, "Wind Matrix", Wind, true],
      ["fuel", null, "Fuel Monitoring", Fuel, true],
      ["notams", null, "NOTAMs", TriangleAlert, true],
    ], FileText],
    ["In flight", [
      ["weather", null, "Weather", CloudSun],
      ["diversion", null, "Diversion", LifeBuoy, true],
      ["charts", null, "Charts", BookOpen],
      ["map", null, "Map", Globe],
      ...(acars ? [["acars", null, "ACARS", Radio]] : []),
    ], Plane],
    ["Operations", [
      ["performance", null, "Performance", Calculator, true],
      ["manifest", null, "Manifest", Users, true],
      ["checklists", null, "Checklists", ClipboardCheck],
      ["notes", null, "Notes", NotebookPen],
      ["soon", null, "Fuel Req", Droplet],
      ["soon", null, "NOTOC", ClipboardCheck],
      ["soon", null, "Delay Codes", ClockIcon],
      ["soon", null, "Air Safety Report", Shield],
    ], Calculator],
    ["Pilot", [
      ["roster", null, "Roster", CalendarDays],
      ["statistics", null, "Statistics", ChartColumnIncreasing],
      ["logbook", null, "Logbook", BookMarked],
      ["taxi", null, "Taxi Overspeed", Gauge],
      ["href", "https://vamsys.io/phoenix/flight-center/booking", "vAMSYS", Database],
      ["profile", null, "Profile", UserCircle],
      ["settings", null, "Settings", SettingsIcon],
    ], UserCircle],
  ]
}

export function Sidebar({ active, flightView, hasFlight, navigate, openFlightView, open, onClose, collapsed, acars }) {
  const close = useRef(null)
  const baseId = useId()
  const groups = navGroups(acars)
  const isCurrent = (id, view) => active === id && (!view || view === flightView || (view === "ofp" && ofpViews.includes(flightView)))
  const activeGroup = groups.find(([title, items]) => title && items.some(([id, view]) => isCurrent(id, view)))?.[0] ?? null
  const [openGroup, setOpenGroup] = useState(activeGroup)
  useEffect(() => { if (activeGroup) setOpenGroup(activeGroup) }, [activeGroup])
  useEffect(() => {
    if (!open) return
    const frame = requestAnimationFrame(() => close.current?.focus())
    function escape(event) { if (event.key === "Escape") onClose() }
    window.addEventListener("keydown", escape)
    return () => { cancelAnimationFrame(frame); window.removeEventListener("keydown", escape) }
  }, [open])

  const item = ([id, view, label, Icon, needsFlight]) => id === "href"
    ? <Button key={label} asChild variant="ghost" className="dock-button"><a href={view} target="_blank" rel="noopener noreferrer" title={label} onClick={onClose}>
      <Icon aria-hidden="true" /><span className="dock-label">{label}</span><ExternalLink className="dock-external ml-auto opacity-70" aria-hidden="true" /><span className="sr-only"> (opens in new tab)</span>
    </a></Button>
    : id === "soon"
      ? <Button key={label} variant="ghost" className="dock-button" disabled title={`${label}, coming soon`}><Icon aria-hidden="true" /><span className="dock-label">{label}</span><span className="dock-note">Soon</span></Button>
      : <Button key={label} variant="ghost" className="dock-button"
        disabled={needsFlight && !hasFlight} title={needsFlight && !hasFlight ? "Import a dispatch first" : label}
        aria-current={isCurrent(id, view) ? "page" : undefined}
        onClick={() => { onClose(); view ? openFlightView(view) : navigate(id) }}>
        <Icon aria-hidden="true" /><span className="dock-label">{label}</span>
      </Button>

  return <>
    {open && <button className="nav-scrim" type="button" aria-label="Close navigation" onClick={onClose} />}
    <aside id="module-navigation" className={`module-dock ${open ? "is-open" : ""} ${collapsed ? "is-collapsed" : ""}`} aria-label="EFB navigation">
      <div className="module-dock-header"><Button ref={close} variant="ghost" size="icon" className="nav-close size-11" onClick={onClose} aria-label="Close navigation"><X /></Button></div>
      <nav className="module-dock-list" aria-label="Modules">
        {groups.map(([title, items, GroupIcon], index) => {
          if (!title) return items.map(item)
          const expanded = openGroup === title
          const panelId = `${baseId}-group-${index}`
          return <div key={title} className="module-dock-group" data-open={expanded || undefined}>
            <Button variant="ghost" className="dock-button dock-group-button" aria-expanded={expanded} aria-controls={panelId}
              data-has-current={activeGroup === title || undefined} title={title} onClick={() => setOpenGroup(expanded ? null : title)}>
              <GroupIcon aria-hidden="true" /><span className="dock-label">{title}</span><ChevronDown className="dock-chevron" aria-hidden="true" />
            </Button>
            <div id={panelId} role="group" aria-label={title} className="dock-group-items" inert={!expanded}>
              <div className="dock-group-inner">{items.map(item)}</div>
            </div>
          </div>
        })}
      </nav>
    </aside>
  </>
}
