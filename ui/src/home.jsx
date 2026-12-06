import { Plane, TriangleAlert } from "lucide-react"
import { Button } from "@/components/ui/button"
import { BriefingDashboard } from "./dashboard"

export function Home({ flight, entries = {}, liveProgress, navigate, openFlightView, openWeather, hasSimbrief }) {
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
    <footer className="home-footer">
      <p><TriangleAlert aria-hidden="true" />For flight simulation use only. Not for real-world navigation or flight operations.</p>
      <small>© {new Date().getUTCFullYear()} Indonesia Journey Virtual</small>
    </footer>
  </div>
}
