import { useEffect, useRef, useState } from "react"
import { Radio, Reply, Send } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { inboxUrl, networks, replyTelex, sendTelex, validCallsign } from "./acars"
import { PageBanner } from "./page-banner"

const messageLimit = 1500
const panelHeader = "section-bar min-h-18 py-2"

export function NetworkSelect({ id, value, onChange, disabled }) {
  return <div className="space-y-2">
    <Label htmlFor={id}>Network</Label>
    <Select value={value} onValueChange={onChange} disabled={disabled}>
      <SelectTrigger id={id} className="touch-control min-w-32"><SelectValue placeholder="Choose network" /></SelectTrigger>
      <SelectContent>{networks.map(([key, label]) => <SelectItem key={key} value={key}>{label}</SelectItem>)}</SelectContent>
    </Select>
  </div>
}

function TelexComposer({ replyTo, replyNetwork, onCancel, onSent }) {
  const [network, setNetwork] = useState(null)
  const [callsign, setCallsign] = useState("")
  const [draft, setDraft] = useState("")
  const [sending, setSending] = useState(false)
  const [status, setStatus] = useState(null)
  const replying = replyTo !== undefined
  const to = replyTo ?? callsign.trim().toUpperCase()
  const text = draft.trim().replace(/\s+/g, " ")
  const invalidText = /[^\x20-\x7E]/.test(text)
  const ready = !sending && (replying || network && validCallsign(to)) && text.length > 0 && !invalidText
  const messageId = replying ? "reply-message" : "telex-message"
  const hintId = `${messageId}-hint`

  async function submit(event) {
    event.preventDefault()
    if (!ready) return
    setSending(true)
    setStatus(null)
    try {
      await (replying ? replyTelex(to, text.toUpperCase(), replyNetwork) : sendTelex(to, text.toUpperCase(), { network }))
      if (replying) {
        onSent()
      } else {
        setDraft("")
        setStatus({ text: `Hoppie accepted the telex for ${to} on ${networks.find(([key]) => key === network)[1]}.` })
      }
    } catch (error) {
      setStatus({ error: true, text: error.name === "TimeoutError"
        ? "Request timed out. Check before resending; Hoppie may have accepted it."
        : error.message })
    } finally {
      setSending(false)
    }
  }

  return <form className={replying ? "space-y-3 border-t pt-3" : "space-y-4 p-4 sm:p-5"} onSubmit={submit}>
    {!replying && <NetworkSelect id="telex-network" value={network} onChange={value => { setNetwork(value); setStatus(null) }} disabled={sending} />}
    {!replying && <div className="max-w-xs space-y-2">
      <Label htmlFor="telex-to">Recipient callsign</Label>
      <Input id="telex-to" className="touch-control bg-muted font-mono" aria-describedby="telex-to-hint"
        autoComplete="off" autoCapitalize="characters" spellCheck={false} value={callsign} disabled={sending}
        onChange={event => { setCallsign(event.target.value); setStatus(null) }} required />
      <p id="telex-to-hint" className="secondary-copy text-xs">3–8 letters or digits.</p>
    </div>}
    <div className="space-y-2">
      <Label htmlFor={messageId}>{replying ? <>Reply to <span className="font-mono">{to}</span></> : "Message"}</Label>
      <Textarea id={messageId} className={replying ? "min-h-20 resize-y bg-muted" : "min-h-28 resize-y bg-muted"}
        maxLength={messageLimit} aria-describedby={hintId} aria-invalid={invalidText || undefined}
        value={draft} disabled={sending} autoFocus={replying}
        onChange={event => { setDraft(event.target.value); setStatus(null) }} required />
      <div className="flex flex-wrap justify-between gap-x-4 gap-y-1 text-xs">
        <p id={hintId} className={invalidText ? "text-destructive" : "secondary-copy"}>
          {invalidText ? "Use unaccented letters, numbers, or standard punctuation." : "Sent as one line in uppercase."}
        </p>
        <span className="secondary-copy tabular-nums">{draft.length} / {messageLimit}</span>
      </div>
    </div>
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <Button className="touch-control" type="submit" disabled={!ready}>
        <Send aria-hidden="true" />{sending ? "Sending…" : replying ? "Send reply" : "Send telex"}
      </Button>
      {replying && <Button className="touch-control" type="button" variant="ghost" onClick={onCancel} disabled={sending}>Cancel</Button>}
      <p role="status" className={`text-sm ${status?.error ? "text-destructive" : "secondary-copy"}`}>{status?.text}</p>
    </div>
  </form>
}

function InboxMessage({ message, replying, replyOpen, onOpen, onClose }) {
  const { from, time, text, network = "ivao" } = message
  const [replied, setReplied] = useState(false)
  const replyButton = useRef(null)
  const received = new Date(time * 1000).toISOString()

  function closeReply() {
    onClose()
    requestAnimationFrame(() => replyButton.current?.focus())
  }

  return <li className="space-y-3 px-4 py-3">
    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
      <span className="wrap-anywhere font-mono text-sm font-semibold">{from} <span className="secondary-copy text-xs font-normal uppercase">{network}</span></span>
      <time className="secondary-copy font-mono text-xs" dateTime={received}>{received.slice(0, 16).replace("T", " ")}Z</time>
    </div>
    <p className="whitespace-pre-wrap wrap-anywhere text-sm leading-relaxed">{text}</p>
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <Button ref={replyButton} type="button" variant="outline" size="sm" className="touch-control"
        aria-label={`Reply to ${from}`} aria-expanded={replying} onClick={onOpen} disabled={replyOpen}>
        <Reply aria-hidden="true" />Reply
      </Button>
      <p className="secondary-copy text-xs" role="status">{replied ? "Reply accepted by Hoppie." : ""}</p>
    </div>
    {replying && <TelexComposer replyTo={from} replyNetwork={network} onCancel={closeReply} onSent={() => { setReplied(true); closeReply() }} />}
  </li>
}

function StaffInbox() {
  const [state, setState] = useState(null)
  const [revision, setRevision] = useState(0)
  const [replyKey, setReplyKey] = useState(null)

  useEffect(() => {
    const controller = new AbortController()
    async function readInbox() {
      try {
        const response = await fetch(inboxUrl, { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(20000)]) })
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
  return <section className="panel w-full min-w-0 overflow-hidden xl:flex-[3_1_0%]" aria-labelledby="acars-inbox-title">
    <div className={`${panelHeader} justify-between`}>
      <h2 className="section-title" id="acars-inbox-title">Inbox</h2>
      <Button type="button" variant="outline" className="touch-control" disabled={state.pending || replyKey !== null}
        onClick={() => { setState({ ...state, pending: true }); setRevision(revision + 1) }}>
        {state.pending ? "Refreshing…" : "Refresh"}
      </Button>
    </div>
    {state.pending && <p className="secondary-copy px-4 pt-3 text-sm" role="status">Checking for new telexes…</p>}
    {state.error ? <p className="px-4 py-3 text-sm text-destructive" role="status">Inbox unavailable. Refresh to try again.</p>
      : state.messages?.length === 0 ? <p className="secondary-copy px-4 py-3 text-sm">No telexes. Non-weather messages addressed to the ops station appear here.</p>
      : state.messages && <ol className="divide-y xl:max-h-[32rem] xl:overflow-y-auto" aria-label="Received telexes" reversed>
        {state.messages.slice().reverse().map((message, index) => {
          const key = `${message.time}-${message.from}-${state.messages.length - index}`
          return <InboxMessage key={key} message={message} replying={replyKey === key} replyOpen={state.pending || replyKey !== null}
            onOpen={() => setReplyKey(key)} onClose={() => setReplyKey(null)} />
        })}
      </ol>}
  </section>
}

export function Acars({ showInbox }) {
  return <div className="space-y-4">
    <PageBanner title="ACARS" icon={Radio} />
    <div className="flex flex-wrap items-start gap-4">
      {showInbox && <StaffInbox />}
      <section className="panel w-full min-w-0 max-w-2xl overflow-hidden xl:flex-[2_1_0%]" aria-labelledby="free-telex-title">
        <h2 className={`${panelHeader} section-title`} id="free-telex-title">Free TELEX</h2>
        <TelexComposer />
      </section>
    </div>
  </div>
}
