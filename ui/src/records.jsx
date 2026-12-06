import { useCallback, useEffect, useState } from "react"
import { BookOpen, CalendarDays, ChartColumnIncreasing, ExternalLink, RefreshCw } from "lucide-react"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { PageBanner } from "./page-banner"

function useRecords(kind) {
  const [state, setState] = useState({ loading: true })
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    setState({ loading: true })
    fetch(`/ops/index.php?vamsys_records=${kind}`, { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(20000)]) })
      .then(async res => {
        if (res.redirected || res.status === 403) return { auth: true }
        if (!res.ok) throw new Error(String(res.status))
        return { data: await res.json() }
      })
      .catch(() => ({ failed: true }))
      .then(next => { if (!controller.signal.aborted) setState(next) })
    return () => controller.abort()
  }, [kind, attempt])
  return { ...state, reload: useCallback(() => setAttempt(n => n + 1), []) }
}

function RecordsPage({ kind, icon, title, records, children }) {
  const { loading, auth, failed, data, reload } = records
  return <div className="space-y-5">
    <PageBanner icon={icon} title={title} />
    <div className="flex justify-end">
      <Button variant="outline" size="sm" onClick={reload} disabled={loading} aria-label={`Refresh ${kind}`}><RefreshCw aria-hidden="true" />Refresh</Button>
    </div>
    {loading ? <section className="panel space-y-3 p-5" aria-busy="true"><Skeleton className="h-6 w-1/3" /><Skeleton className="h-24 w-full" /></section> :
      auth || failed || !data ? <Alert variant="destructive">
        <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
          {auth ? "Sign out and sign in again to allow the EFB to read your vAMSYS records." : `vAMSYS could not load your ${kind}. Try again.`}
          {!auth && <Button variant="outline" size="sm" onClick={reload}>Retry</Button>}
        </AlertDescription>
      </Alert> : children(data)}
  </div>
}

const DASH = "—"
const show = value => {
  if (value === null || value === undefined || value === "") return DASH
  if (typeof value === "object") return Object.entries(value).map(([k, v]) => `${k}: ${show(v)}`).join(", ")
  return typeof value === "number" ? String(Math.round(value * 100) / 100) : String(value)
}
// vAMSYS sends flight time as { formatted: "444:41", seconds } and points as { regular, bonus, sum }; bare numbers are minutes / points.
const hhmm = value => {
  if (value && typeof value === "object") {
    if (value.formatted) return value.formatted
    value = Number.isFinite(value.seconds) ? value.seconds / 60 : null
  }
  if (typeof value !== "number" || !(value >= 0)) return show(value)
  const total = Math.round(value)
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`
}
const points = value => value && typeof value === "object" ? show(value.sum ?? (value.regular ?? 0) + (value.bonus ?? 0)) : show(value)
const pointsDetail = value => value && typeof value === "object" && value.bonus ? `${show(value.regular)} + ${show(value.bonus)} bonus` : null
// Period values may be a bare value or an object carrying the metric under `key`.
const pick = (value, key) => value && typeof value === "object" ? value[key] : value
const utc = iso => {
  const date = new Date(iso)
  return iso && !Number.isNaN(date.getTime()) ? date.toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC" }) + "Z" : DASH
}
const airport = (airports, id) => airports?.[id]?.icao_code || `Airport #${id}`
const rowsOf = data => Array.isArray(data?.data) ? data.data : []

const periods = [["today", "Today"], ["thirty", "Last 30 days"], ["year_to_date", "Year to date"], ["all_time", "All time"]]

export function Statistics() {
  const records = useRecords("statistics")
  return <RecordsPage kind="statistics" icon={ChartColumnIncreasing} title="Statistics" records={records}>
    {({ data: s }) => {
      if (!s || typeof s !== "object") return <p className="panel secondary-copy p-5">{DASH}</p>
      const all = s.pireps_all_time
      const headline = [
        ["PIREPs", show(pick(all, "count") ?? s.pirep_count)],
        ["Flight time", hhmm(s.flight_time_all_time)],
        ["Points", points(s.points_all_time), pointsDetail(s.points_all_time)],
        ["Distance flown", `${show(pick(all, "distance_flown"))} NM`],
        ["Avg landing rate", `${show(pick(all, "landing_rate"))} fpm`],
      ]
      return <>
        <section className="panel grid grid-cols-2 gap-4 p-5 sm:grid-cols-3 lg:grid-cols-5" aria-label="All-time totals">
          {headline.map(([label, value, detail]) => <div key={label} className="min-w-0">
            <p className="secondary-copy text-sm">{label}</p>
            <p className="font-mono text-xl font-semibold tabular-nums">{value}</p>
            {detail && <p className="secondary-copy font-mono text-xs tabular-nums">{detail}</p>}
          </div>)}
        </section>
        <section className="panel overflow-x-auto p-2">
          <Table>
            <TableHeader><TableRow>
              <TableHead>Period</TableHead><TableHead>PIREPs</TableHead><TableHead>Flight time</TableHead><TableHead>Points</TableHead><TableHead>Distance (NM)</TableHead><TableHead>Landing rate (fpm)</TableHead>
            </TableRow></TableHeader>
            <TableBody>{periods.map(([key, label]) => <TableRow key={key}>
              <TableCell className="font-semibold">{label}</TableCell>
              <TableCell>{show(pick(s[`pireps_${key}`], "count"))}</TableCell>
              <TableCell>{hhmm(s[`flight_time_${key}`])}</TableCell>
              <TableCell>{points(s[`points_${key}`])}</TableCell>
              <TableCell>{show(pick(s[`pireps_${key}`], "distance_flown"))}</TableCell>
              <TableCell>{show(pick(s[`pireps_${key}`], "landing_rate"))}</TableCell>
            </TableRow>)}</TableBody>
          </Table>
        </section>
        <p className="secondary-copy text-sm">Generated {utc(s.generated_at)}</p>
      </>
    }}
  </RecordsPage>
}

export function Logbook() {
  const records = useRecords("logbook")
  return <RecordsPage kind="logbook" icon={BookOpen} title="Logbook" records={records}>
    {data => {
      const rows = rowsOf(data)
      return !rows.length ? <p className="panel secondary-copy p-5">No PIREPs filed yet.</p> :
        <section className="panel overflow-x-auto p-2">
          <Table>
            <TableHeader><TableRow>
              <TableHead>Date (UTC)</TableHead><TableHead>Flight</TableHead><TableHead>Route</TableHead><TableHead>Block</TableHead><TableHead>Distance (NM)</TableHead><TableHead>Landing (fpm)</TableHead><TableHead>Status</TableHead><TableHead>Points</TableHead>
            </TableRow></TableHeader>
            <TableBody>{rows.map((p, index) => <TableRow key={p.id ?? index}>
              <TableCell>{utc(p.departure_time)}</TableCell>
              <TableCell className="font-semibold">{show(p.flight_number || p.callsign)}</TableCell>
              <TableCell className="whitespace-nowrap">{airport(data.airports, p.departure_id)} → {airport(data.airports, p.arrival_id)}</TableCell>
              <TableCell>{hhmm(p.block_time)}</TableCell>
              <TableCell>{show(p.distance)}</TableCell>
              <TableCell>{show(p.landing_rate)}</TableCell>
              <TableCell>{show(p.status)}</TableCell>
              <TableCell>{show(p.points)}</TableCell>
            </TableRow>)}</TableBody>
          </Table>
        </section>
    }}
  </RecordsPage>
}

export function Roster() {
  const records = useRecords("roster")
  return <RecordsPage kind="roster" icon={CalendarDays} title="Roster" records={records}>
    {data => {
      const rosters = rowsOf(data)
      return !rosters.length ? <section className="panel flex flex-wrap items-center justify-between gap-3 p-5">
        <p className="secondary-copy">No personal rosters. Create one in vAMSYS.</p>
        <Button asChild variant="outline"><a href="https://vamsys.io/phoenix" target="_blank" rel="noopener noreferrer"><ExternalLink aria-hidden="true" />Open vAMSYS</a></Button>
      </section> : rosters.map((r, index) => <section key={r.id ?? index} className="panel p-5">
        <h2 className="section-title">{show(r.name)}</h2>
        <ol className="mt-3 space-y-1 text-sm">
          {(Array.isArray(r.details) ? r.details : []).map((leg, i) => <li key={i}>
            {airport(data.airports, leg?.departure?.airport_id)} → {airport(data.airports, leg?.arrival?.airport_id)}
          </li>)}
        </ol>
      </section>)
    }}
  </RecordsPage>
}
