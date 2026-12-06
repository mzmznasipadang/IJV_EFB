import { useCallback, useEffect, useMemo, useState } from "react"
import { flightNetwork } from "./acars.js"
import { dispatchId, field, flightNotams, flightNumber, notamKey, routeSigmets, sigmetId, sigmetTelex } from "./dispatch.js"

const seenKey = id => `ijv-efb-notify-seen:${id}`
const readSeen = id => { try { return Number(localStorage.getItem(seenKey(id))) || 0 } catch { return 0 } }
const flightView = "briefing" // the flight folder tab that holds the ACARS panel and SIGWX list

// uplinks sent since the dispatch was generated
export function uplinkTelex(entries, generated, seenAt) {
  const since = Number(generated) || 0
  return [entries ?? []].flat().filter(e => e?.dir === "up" && Number(e.time) >= since).map(e => ({
    id: `telex-${e.time}-${String(e.text).slice(0, 20)}`, kind: "telex", title: String(e.text ?? "").slice(0, 60),
    time: Number(e.time) || null, unread: Number(e.time) > seenAt, target: { page: "flight", view: flightView },
  }))
}

// one item per airport with NOTAMs not marked read
export function unreadNotams(flight, read = {}) {
  const seen = new Set()
  const byCode = new Map()
  for (const { code, notams } of flightNotams(flight)) {
    for (const n of notams) {
      const key = notamKey(code, n)
      if (read[key] === true || seen.has(key)) continue
      seen.add(key)
      byCode.set(code, [...(byCode.get(code) || []), n])
    }
  }
  return [...byCode].map(([code, unread]) => {
    const priority = unread.filter(n => n.score > 0).length
    return { id: `notam-${code}`, kind: "notam", title: `${code} · ${unread.length} unread NOTAM${unread.length === 1 ? "" : "s"}`,
      detail: priority ? `${priority} priority` : "", time: null, unread: true, count: unread.length, target: { page: "notams" } }
  })
}

export function sigwxItems(flight, sigmets) {
  return routeSigmets(flight, sigmets).map(s => ({
    id: `sigwx-${sigmetId(s)}`, kind: "sigwx", title: `${s.firId} SIGMET ${s.seriesId} · ${s.hazard}`, detail: sigmetTelex(s),
    time: Number(s.validTimeFrom) || null, unread: true, target: { page: "flight", view: flightView },
  }))
}

export const notificationCount = items => items.reduce((sum, i) => sum + (i.kind === "notam" ? i.count : i.unread ? 1 : 0), 0)

function usePoll(url, enabled, ms) {
  const [data, setData] = useState(null)
  useEffect(() => {
    setData(null)
    if (!enabled) return
    const ctl = new AbortController()
    const load = async () => {
      try {
        const response = await fetch(url, { signal: AbortSignal.any([ctl.signal, AbortSignal.timeout(20000)]) })
        if (response.ok) setData(await response.json())
      } catch { /* offline or aborted */ }
    }
    load()
    const timer = setInterval(load, ms)
    return () => { ctl.abort(); clearInterval(timer) }
  }, [url, enabled, ms])
  return data
}

export function useNotifications({ flight, notamRead, acars }) {
  const id = flight ? dispatchId(flight) : ""
  const callsign = flight ? (field(flight.atc, "callsign") || flightNumber(flight) || "").toUpperCase() : ""
  const network = acars && id ? flightNetwork(id) : null
  const [seenAt, setSeenAt] = useState(() => readSeen(id))
  useEffect(() => setSeenAt(readSeen(id)), [id])
  const entries = usePoll(network && callsign ? `/ops/index.php?hoppie=1&callsign=${encodeURIComponent(callsign)}&network=${encodeURIComponent(network)}` : "", !!(network && callsign), 60000)
  const sigmets = usePoll("/ops/index.php?sigmets=1", !!flight, 600000)
  const generated = flight ? field(flight.params, "time_generated") : 0
  const telex = useMemo(() => uplinkTelex(entries, generated, seenAt).map(i => ({ ...i, detail: String(network).toUpperCase() })), [entries, generated, seenAt, network])
  const items = useMemo(() => flight ? [...telex, ...unreadNotams(flight, notamRead), ...(sigmets ? sigwxItems(flight, sigmets) : [])] : [], [flight, telex, notamRead, sigmets])
  const markSeen = useCallback(() => {
    const newest = Math.max(0, ...telex.map(i => i.time ?? 0))
    if (!newest) return
    try { localStorage.setItem(seenKey(id), String(newest)) } catch { /* storage unavailable */ }
    setSeenAt(newest)
  }, [telex, id])
  return { items, count: notificationCount(items), markSeen }
}
