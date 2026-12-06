import { useCallback, useEffect, useState } from "react"
import { CircleCheck, Gauge, RefreshCw, TriangleAlert } from "lucide-react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Section } from "@/components/ui/section"
import { Skeleton } from "@/components/ui/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tile } from "@/components/ui/tile"
import { PageBanner } from "./page-banner"

const utc = iso => iso ? `${new Date(iso).toISOString().slice(0, 16).replace("T", " ")}Z` : "—"
const utcDay = iso => iso ? new Date(iso).toISOString().slice(0, 10) : "—"

function useTaxi() {
  const [state, setState] = useState({ loading: true })
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    setState({ loading: true })
    fetch("/ops/index.php?taxi_overspeed=1", { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(30000)]) })
      .then(async res => {
        if (res.redirected || res.status === 403) return { auth: true }
        if (!res.ok) throw new Error(String(res.status))
        return { data: await res.json() }
      })
      .catch(() => ({ failed: true }))
      .then(next => { if (!controller.signal.aborted) setState(next) })
    return () => controller.abort()
  }, [attempt])
  return { ...state, reload: useCallback(() => setAttempt(n => n + 1), []) }
}

const rules = limit => [
  `Taxiing faster than ${limit.kt} kt for more than ${limit.seconds} s in one continuous event is one strike.`,
  "At most one strike is recorded per flight.",
  `${limit.max} strikes means a temporary suspension and a retraining flight.`,
  "One strike is removed on the 1st of every month, oldest first (not while suspended).",
  "Takeoff rolls and landing rollouts are excluded.",
  "Manual PIREPs without position data are not evaluated.",
]

function Content({ data }) {
  const max = data.max_strikes
  const left = Math.max(0, max - data.active_strikes)
  const tone = data.banned ? "danger" : data.active_strikes === 0 ? "success" : "warning"
  const strikes = data.strikes ?? []
  return <>
    <Tile icon={Gauge} title="Active strikes" value={`${data.active_strikes} / ${max}`} tone={tone}
      meta={data.banned ? "Suspended" : `${left} ${left === 1 ? "chance" : "chances"} remaining`} />
    {data.banned && <Alert variant="destructive">
      <TriangleAlert aria-hidden="true" />
      <AlertTitle>Temporarily suspended since {utc(data.banned_since)}</AlertTitle>
      <AlertDescription>Fly a retraining flight: a full flight with taxi speed at or below {data.limit_kt} kt the whole time. Your next clean PIREP lifts the suspension and resets your strikes.</AlertDescription>
    </Alert>}
    {!data.banned && data.retraining_pirep_id != null && <Alert>
      <CircleCheck aria-hidden="true" className="text-status-success" />
      <AlertDescription>Retraining flight PIREP #{data.retraining_pirep_id} cleared your suspension.</AlertDescription>
    </Alert>}
    <Section title="How this works">
      <ul className="secondary-copy list-disc space-y-1 pl-5">
        {rules({ kt: data.limit_kt, seconds: data.min_seconds, max }).map(text => <li key={text}>{text}</li>)}
      </ul>
    </Section>
    <Section title="Your strikes" className="overflow-x-auto">
      {!strikes.length ? <p className="secondary-copy">No strikes on record. Nice taxiing.</p> :
        <Table>
          <TableHeader><TableRow>
            <TableHead>Date (UTC)</TableHead><TableHead>Flight</TableHead><TableHead className="text-right">Max speed (kt)</TableHead><TableHead className="text-right">Duration (s)</TableHead><TableHead>Status</TableHead>
          </TableRow></TableHeader>
          <TableBody>{strikes.map(s => <TableRow key={s.pirep_id}>
            <TableCell>{utcDay(s.date)}</TableCell>
            <TableCell className="font-semibold">{s.flight || "—"}</TableCell>
            <TableCell className="text-right font-mono tabular-nums">{s.max_speed_kt}</TableCell>
            <TableCell className="text-right font-mono tabular-nums">{s.duration_s}</TableCell>
            <TableCell>{s.active
              ? <Badge className="bg-status-warning-bg text-status-warning">Active</Badge>
              : <Badge variant="outline">Expired on {s.expired_on}</Badge>}</TableCell>
          </TableRow>)}</TableBody>
        </Table>}
    </Section>
    <p className="secondary-copy">
      Think a strike is wrong? Contact IJV Operations; staff can review the ACARS data.
      {data.checked_through && <> Checked through <span className="font-mono tabular-nums">{utc(data.checked_through)}</span>.</>}
    </p>
  </>
}

export function TaxiOverspeed() {
  const { loading, auth, failed, data, reload } = useTaxi()
  return <div className="space-y-5">
    <PageBanner icon={Gauge} title="Taxi Overspeed" />
    <div className="flex justify-end">
      <Button variant="outline" size="sm" className="min-h-11" onClick={reload} disabled={loading} aria-label="Refresh taxi overspeed"><RefreshCw aria-hidden="true" />Refresh</Button>
    </div>
    {loading ? <section className="panel space-y-3 p-5" aria-busy="true"><Skeleton className="h-28 w-full" /><Skeleton className="h-24 w-full" /></section> :
      auth || failed || !data ? <Alert variant="destructive">
        <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
          {auth ? "Sign out and sign in again to allow the EFB to read your vAMSYS flights." : "Taxi overspeed records could not be loaded. Try again."}
          {!auth && <Button variant="outline" size="sm" className="min-h-11" onClick={reload}>Retry</Button>}
        </AlertDescription>
      </Alert> : <Content data={data} />}
  </div>
}
