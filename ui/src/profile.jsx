import { useState } from "react"
import { ExternalLink, TriangleAlert, UserCircle } from "lucide-react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Section } from "@/components/ui/section"
import { Stat, StatGrid } from "@/components/ui/stat"
import { PageBanner } from "./page-banner"

const acarsOptions = [["hoppie", "Hoppie"], ["none", "None"]]

export function Profile({ config }) {
  const [simbrief, setSimbrief] = useState(config.simbriefId || "")
  const [acars, setAcars] = useState(config.acarsPref === "hoppie" ? "hoppie" : "none")
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")
  const trimmed = simbrief.trim()
  const invalid = trimmed !== "" && !/^[A-Za-z0-9_.-]{1,40}$/.test(trimmed)

  async function save(event) {
    event.preventDefault()
    if (invalid) return
    setSaving(true)
    setError("")
    try {
      const response = await fetch("/ops/index.php?profile=1", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ simbrief_id: trimmed, acars_pref: acars }),
      })
      if (response.ok) return location.reload() // the server renders config, so reload to pick up the change
      setError(response.status === 400 ? "The server rejected these values. Check the SimBrief ID and try again." : `Saving failed (HTTP ${response.status}). Try again.`)
    } catch {
      setError("Could not reach the server. Check your connection and try again.")
    }
    setSaving(false)
  }

  return <div className="space-y-4">
    <PageBanner icon={UserCircle} title="Profile" detail={config.pilotCallsign} />
    <Section title="General information" action={<Button asChild variant="outline" size="sm" className="min-h-11">
      <a href="https://vamsys.io/phoenix" target="_blank" rel="noopener noreferrer">vAMSYS profile<ExternalLink aria-hidden="true" /><span className="sr-only"> (opens in new tab)</span></a>
    </Button>}>
      <StatGrid>
        <Stat label="Callsign" value={config.pilotCallsign || "—"} />
        <Stat label="Name" value={(config.pilotName || "").replace(/^Capt\.\s+/i, "") || "—"} />
        <Stat label="vAMSYS pilot ID" value={config.vamsysPilotId || "—"} />
      </StatGrid>
    </Section>
    <form onSubmit={save} className="space-y-4" noValidate>
      <Section title="Dispatch">
        <div className="max-w-md space-y-2">
          <Label htmlFor="profile-simbrief">SimBrief username or ID</Label>
          <Input id="profile-simbrief" className="min-h-11 font-mono" value={simbrief} onChange={e => setSimbrief(e.target.value)}
            autoComplete="off" maxLength={40} aria-invalid={invalid} aria-describedby="profile-simbrief-hint" />
          <p id="profile-simbrief-hint" className={`text-sm ${invalid ? "text-destructive" : "secondary-copy"}`}>
            {invalid ? "Use letters, numbers, dot, dash or underscore (up to 40 characters)." : "Leave blank to load your active vAMSYS booking."}
          </p>
        </div>
      </Section>
      <Section title="ACARS">
        <div role="radiogroup" aria-label="Preferred ACARS" className="flex flex-wrap gap-2">
          {acarsOptions.map(([value, label]) => <Button key={value} type="button" role="radio" aria-checked={acars === value}
            variant={acars === value ? "default" : "outline"} className="min-h-11 min-w-24" onClick={() => setAcars(value)}>{label}</Button>)}
        </div>
        <p className="secondary-copy mt-2">Hoppie enables telex for loadsheets, uplinks and SIGWX.</p>
      </Section>
      {error && <Alert variant="destructive"><TriangleAlert aria-hidden="true" /><AlertTitle>Could not save profile</AlertTitle><AlertDescription>{error}</AlertDescription></Alert>}
      <Button type="submit" className="min-h-11" disabled={saving || invalid}>{saving ? "Saving…" : "Save changes"}</Button>
    </form>
  </div>
}
