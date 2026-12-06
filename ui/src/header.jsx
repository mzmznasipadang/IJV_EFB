import { useEffect, useState } from "react"
import { Bell, Bookmark, BookmarkCheck, ChevronLeft, LogOut, Menu, Route, Settings as SettingsIcon, UserCircle, Wifi, WifiOff } from "lucide-react"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { appearanceOptions, useAppearance } from "./appearance"
import { dispatchTiming, field } from "./dispatch"
import { useNotifications } from "./notifications"
import { navGroups } from "./sidebar"

const utc = seconds => `${new Date(seconds * 1000).toISOString().slice(11, 16).replace(":", "")}Z`

function Clock() {
  const [time, setTime] = useState(() => new Date())
  useEffect(() => {
    const timer = setInterval(() => setTime(new Date()), 1000)
    return () => clearInterval(timer)
  }, [])
  return <time className="shrink-0 font-mono text-sm font-semibold tabular-nums" aria-label="UTC clock">
    {time.toISOString().slice(11, 16).replace(":", "")}Z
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
  return <span className={`hidden shrink-0 sm:inline-flex ${online ? "text-status-success" : "text-status-danger"}`} role="status" aria-label={label} title={label}><Icon className="size-5" aria-hidden="true" /></span>
}

function FlightBlock({ flight }) {
  const { etd, eta } = dispatchTiming(flight)
  const end = (code, label, time) => <div className="flex min-w-0 flex-col leading-tight">
    <span className="font-mono text-sm font-bold sm:text-base">{code || "----"}</span>
    <span className="hidden text-xs text-muted-foreground sm:block">{label} <span className="font-mono">{time == null ? "—" : utc(time)}</span></span>
  </div>
  return <div className="flex min-w-0 items-center gap-1 overflow-hidden pl-1 sm:gap-3 sm:pl-2">
    {end(field(flight.origin, "icao_code"), "ETD", etd)}
    <Route className="size-4 shrink-0 text-muted-foreground sm:size-5" aria-hidden="true" />
    {end(field(flight.destination, "icao_code"), "ETA", eta)}
  </div>
}

const kindHeadings = [["telex", "ACARS"], ["notam", "NOTAMs"], ["sigwx", "SIGWX on route"]]

function Notifications({ flight, notamRead, acars, navigate, openFlightView }) {
  const { items, count, markSeen } = useNotifications({ flight, notamRead, acars })
  return <DropdownMenu onOpenChange={open => open && markSeen()}>
    <DropdownMenuTrigger asChild>
      <Button className="relative size-11" variant="ghost" size="icon" aria-label={count ? `Notifications, ${count} new` : "Notifications"}>
        <Bell />
        {count > 0 && <span className="absolute right-0.5 top-0.5 min-w-5 rounded-full bg-priority-badge-bg px-1 text-center text-[0.6875rem] font-bold leading-5 text-priority-badge-ink" aria-hidden="true">{count > 99 ? "99+" : count}</span>}
      </Button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="end" className="max-h-[70vh] w-80 max-w-[calc(100vw-1rem)] overflow-y-auto">
      {items.length === 0 && <p className="px-3 py-4 text-sm text-muted-foreground">No notifications</p>}
      {kindHeadings.map(([kind, heading]) => {
        const group = items.filter(item => item.kind === kind)
        return group.length > 0 && <div key={kind}>
          <DropdownMenuLabel>{heading}</DropdownMenuLabel>
          {group.map(item => <DropdownMenuItem key={item.id} className="min-h-11 items-start gap-2" onSelect={() => item.target.view ? openFlightView(item.target.view) : navigate(item.target.page)}>
            <span className={`mt-1.5 size-2 shrink-0 rounded-full ${item.unread ? "bg-primary" : ""}`} aria-hidden="true" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">{item.unread && <span className="sr-only">New: </span>}{item.title}</span>
              {item.detail && <span className="block truncate text-xs text-muted-foreground">{item.detail}</span>}
            </span>
            {item.time != null && <span className="font-mono text-xs text-muted-foreground">{utc(item.time)}</span>}
          </DropdownMenuItem>)}
        </div>
      })}
    </DropdownMenuContent>
  </DropdownMenu>
}

function Bookmarks({ active, flightView, callsign, acars, navigate, openFlightView }) {
  const key = `ijv-efb-bookmarks:${callsign}`
  const [saved, setSaved] = useState(() => {
    try {
      const list = JSON.parse(localStorage.getItem(key))
      return Array.isArray(list) ? list.filter(item => item?.page) : []
    } catch { return [] }
  })
  const current = { page: active, view: active === "flight" ? flightView : null }
  const same = item => item.page === current.page && (item.view ?? null) === current.view
  const marked = saved.some(same)
  const nav = new Map(navGroups(acars).flatMap(([, items]) => items).filter(([id]) => id !== "soon" && id !== "href").map(item => [item[0], item]))

  function update(next) {
    setSaved(next)
    try { localStorage.setItem(key, JSON.stringify(next)) } catch {}
  }

  return <DropdownMenu>
    <DropdownMenuTrigger asChild>
      <Button className="size-11" variant="ghost" size="icon" aria-label="Bookmarks">{marked ? <BookmarkCheck /> : <Bookmark />}</Button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="end" className="w-64">
      <DropdownMenuItem className="min-h-11" disabled={active === "home"} onSelect={() => update(marked ? saved.filter(item => !same(item)) : [...saved, current])}>
        {marked ? <BookmarkCheck /> : <Bookmark />}{marked ? "Remove bookmark" : "Bookmark this page"}
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      {saved.filter(item => nav.has(item.page)).map(item => {
        const [page, , label, Icon] = nav.get(item.page)
        return <DropdownMenuItem key={`${item.page}:${item.view ?? ""}`} className="min-h-11" onSelect={() => item.view ? openFlightView(item.view) : navigate(page)}>
          <Icon aria-hidden="true" />{label}
        </DropdownMenuItem>
      })}
      {!saved.some(item => nav.has(item.page)) && <p className="px-3 py-2 text-sm text-muted-foreground">No saved pages</p>}
    </DropdownMenuContent>
  </DropdownMenu>
}

export function Header({ active, flight, flightView, goBack, onMenu, menuOpen, navigate, openFlightView, notamRead, config, onSignOut }) {
  const [appearance, chooseAppearance] = useAppearance()
  return <header className="app-header">
    <div className="flex min-w-0 flex-1 items-center gap-0 sm:gap-1">
      <Button className="size-11 shrink-0" variant="ghost" size="icon" onClick={onMenu} aria-label="Toggle navigation" aria-controls="module-navigation" aria-expanded={menuOpen}><Menu /></Button>
      {active !== "home" && <Button className="hidden size-11 shrink-0 sm:inline-flex" variant="ghost" size="icon" onClick={goBack} aria-label="Back"><ChevronLeft /></Button>}
      <span role="img" aria-label="Indonesia Journey Virtual" className="header-logo mx-2 hidden shrink-0 md:block" style={{ "--wordmark-image": "url('/image_0.png')" }} />
      <span aria-hidden="true" className="mr-1 hidden h-8 w-px shrink-0 bg-border md:block" />
      {flight && <FlightBlock flight={flight} />}
    </div>
    <div className="flex shrink-0 items-center gap-0 sm:gap-2">
      <span className="hidden sm:contents"><Clock /></span>
      <ConnectionStatus />
      <Notifications flight={flight} notamRead={notamRead} acars={config.acars} navigate={navigate} openFlightView={openFlightView} />
      <Bookmarks active={active} flightView={flightView} callsign={config.pilotCallsign} acars={config.acars} navigate={navigate} openFlightView={openFlightView} />
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button className="size-11" variant="ghost" size="icon" aria-label="Pilot account"><UserCircle /></Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuLabel className="flex items-center gap-2">{config.pilotName}<span className="account-callsign">{config.pilotCallsign}</span></DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem className="min-h-11" onSelect={() => navigate("profile")}><UserCircle />Profile</DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuLabel>Appearance</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={appearance} onValueChange={chooseAppearance} aria-label="Appearance">
            {appearanceOptions.map(([value, label, Icon]) => <DropdownMenuRadioItem key={value} value={value}>
              <Icon aria-hidden="true" />{label}
            </DropdownMenuRadioItem>)}
          </DropdownMenuRadioGroup>
          <DropdownMenuSeparator />
          {/* Logout is POST-only; the menu unmounts before a native form inside it could submit */}
          <DropdownMenuItem onSelect={onSignOut}><LogOut />Sign out</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Button className="size-11" variant="ghost" size="icon" onClick={() => navigate("settings")} aria-label="Settings" aria-current={active === "settings" ? "page" : undefined}><SettingsIcon /></Button>
    </div>
  </header>
}
