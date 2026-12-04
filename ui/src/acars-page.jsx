import { useEffect, useState } from "react"
import { Radio, Send } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { sendTelex, validCallsign } from "./acars"
import { PageBanner } from "./page-banner"

const messageLimit = 1500

function StaffInbox() {
  const [state, setState] = useState(null)
  const [revision, setRevision] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    async function readInbox() {
      try {
        const response = await fetch("/ops/index.php?acars_inbox=1", {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(20000)]),
        })
        if (response.status === 403 || response.redirected) {
          setState(null)
          return
        }
        if (!response.ok) throw new Error()
        const messages = await response.json()
        if (!Array.isArray(messages)) throw new Error()
        if (!controller.signal.aborted) setState({ messages })
      } catch {
        if (!controller.signal.aborted) setState(revision === 0 ? null : { error: true })
      }
    }
    readInbox()
    return () => controller.abort()
  }, [revision])

  if (!state) return null
  return <section className="panel w-full min-w-0 max-w-2xl overflow-hidden xl:flex-1" aria-labelledby="acars-inbox-title">
    <div className="section-bar flex items-center justify-between gap-3">
      <h2 className="section-title" id="acars-inbox-title">Inbox</h2>
      <Button type="button" variant="outline" className="touch-control" disabled={state.pending}
        onClick={() => { setState({ pending: true }); setRevision(revision + 1) }}>
        {state.pending ? "Refreshing…" : "Refresh"}
      </Button>
    </div>
    {state.pending ? <p className="secondary-copy px-4 py-3 text-sm" role="status">Checking for new telexes…</p>
      : state.error ? <p className="px-4 py-3 text-sm text-destructive" role="status">Inbox unavailable. Refresh to try again.</p>
      : state.messages.length === 0 ? <p className="secondary-copy px-4 py-3 text-sm">No telexes. Non-weather messages addressed to the ops station appear here.</p>
      : <ol className="max-h-[32rem] divide-y overflow-y-auto" aria-label="Received telexes" reversed>
        {state.messages.slice().reverse().map(({ from, time, text }, index) => {
          const received = new Date(time * 1000).toISOString()
          return <li className="space-y-1 px-4 py-3" key={`${time}-${from}-${index}`}>
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <span className="font-mono text-sm font-semibold">{from}</span>
              <time className="secondary-copy font-mono text-xs" dateTime={received}>{received.slice(0, 16).replace("T", " ")}Z</time>
            </div>
            <p className="whitespace-pre-wrap text-sm wrap-anywhere">{text}</p>
          </li>
        })}
      </ol>}
  </section>
}

function FreeTelex() {
  const [callsign, setCallsign] = useState("")
  const [draft, setDraft] = useState("")
  const [sending, setSending] = useState(false)
  const [status, setStatus] = useState(null)
  const to = callsign.trim().toUpperCase()
  const text = draft.trim().replace(/\s+/g, " ")
  const invalidText = /[^\x20-\x7E]/.test(text)
  const ready = !sending && validCallsign(to) && text.length > 0 && !invalidText

  async function submit(event) {
    event.preventDefault()
    if (!ready) return
    setSending(true)
    setStatus(null)
    try {
      await sendTelex(to, text.toUpperCase())
      setDraft("")
      setStatus({ text: `Hoppie accepted the telex for ${to}.` })
    } catch (error) {
      setStatus({ error: true, text: error.name === "TimeoutError"
        ? "Request timed out. Check before resending; Hoppie may have accepted it."
        : error.message })
    } finally {
      setSending(false)
    }
  }

  return (
    <section className="panel w-full min-w-0 max-w-2xl overflow-hidden xl:flex-1" aria-labelledby="free-telex-title">
      <h2 className="section-title section-bar" id="free-telex-title">Free TELEX</h2>
      <form className="space-y-4 p-4 sm:p-5" onSubmit={submit}>
        <div className="max-w-xs space-y-2">
          <Label htmlFor="telex-to">Recipient callsign</Label>
          <Input id="telex-to" className="touch-control bg-muted font-mono" aria-describedby="telex-to-hint"
            autoComplete="off" autoCapitalize="characters" spellCheck={false} value={callsign} disabled={sending}
            onChange={event => { setCallsign(event.target.value); setStatus(null) }} required />
          <p id="telex-to-hint" className="secondary-copy text-xs">3–8 letters or digits.</p>
        </div>
        <div className="space-y-2">
          <Label htmlFor="telex-message">Message</Label>
          <Textarea id="telex-message" className="min-h-28 resize-y bg-muted" maxLength={messageLimit}
            aria-describedby="telex-message-hint" aria-invalid={invalidText || undefined} value={draft} disabled={sending}
            onChange={event => { setDraft(event.target.value); setStatus(null) }} required />
          <div className="flex flex-wrap justify-between gap-x-4 gap-y-1 text-xs">
            <p id="telex-message-hint" className={invalidText ? "text-destructive" : "secondary-copy"}>
              {invalidText ? "Use unaccented letters, numbers, or standard punctuation." : "Sent as one line in uppercase."}
            </p>
            <span className="secondary-copy tabular-nums">{draft.length} / {messageLimit}</span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Button className="touch-control" type="submit" disabled={!ready}><Send aria-hidden="true" />{sending ? "Sending…" : "Send telex"}</Button>
          <p role="status" className={`text-sm ${status?.error ? "text-destructive" : "secondary-copy"}`}>{status?.text}</p>
        </div>
      </form>
    </section>
  )
}

export function Acars({ showInbox }) {
  return <>
    <PageBanner title="ACARS" icon={Radio} />
    <div className="flex flex-wrap items-start gap-4">
      <FreeTelex />
      {showInbox && <StaffInbox />}
    </div>
  </>
}
