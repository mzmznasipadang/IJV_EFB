![IJV Electronic Flight Bag](docs/og-image.png)

# IJV Electronic Flight Bag

The web EFB for Indonesia Journey Virtual crews. Pilots sign in with vAMSYS, import their latest SimBrief dispatch and fly with the OFP, NOTAMs, weather, charts, checklists and Hoppie ACARS in one tab.

Live at [efb.ijvirtual.org](https://efb.ijvirtual.org).

## Features

- **Briefing dashboard:** with a dispatch loaded, Home opens on a Mission+-style overview: the route with ETD/ETA, progress, block and flight time and time to alternate, then NOTAM counts and live METAR flight category for departure, alternate and arrival, plus the flight plan, crew and aircraft cards.
  When Pegasus is tracking a matching vAMSYS booking, the dashboard shows its live phase, progress and ETA. Otherwise it uses the local Navlog estimate.
- **Flight Folder:** imports the latest SimBrief dispatch and shows UTC ETD/ETA, airborne ETE, fuel, weights, the route and NOTAMs. It accepts both numeric seconds and SimBrief v2's ISO timestamps and clock durations. It previews a CDU-style loadsheet and exports the IJV-styled OFP as a PDF.
  Leave the SimBrief ID blank at sign-in to load your active vAMSYS booking instead. If no OFP is linked, the EFB loads the booked route and schedule without inventing NOTAMs, fuel, or a navlog. Use **Load vAMSYS booking** in Flight Folder to refresh it.
- **NOTAMs:** mark individual notices as read. Read notices turn pastel green and stay marked for the current dispatch on this browser.
- **Weather:** METAR and TAF for the departure, destination and alternates, decoded, from aviationweather.gov.
- **Charts and checklists:** PDF libraries served from `charts/` and `checklists/`.
- **Performance tools:** quick calculators for the flight deck.
- **Hoppie ACARS** (opt-in on the login page):
  - **SIGWX watch:** checks the planned route and altitude against international SIGMETs and telexes new hits to the aircraft.
  - **One-tap uplinks:** weather, OFP summary, NOTAM digest and a "new dispatch issued" notice.
  - **Free TELEX:** open `/acars` from the ACARS launcher to send a custom message to a Hoppie callsign without importing a dispatch.
  - **Inbox:** authorized staff can read the newest 50 non-weather telexes and reply directly to their senders. Private telexes and staff replies are not written to pilot history. Valid `WX`, `METAR` and `TAF` requests get an automatic reply instead.
  - **Loadsheet:** after a new vAMSYS login with a SimBrief ID, the EFB reloads the flight plan. With Hoppie enabled, the open EFB tab waits 30 seconds after import, then sends the planned loadsheet once per dispatch and callsign in that browser. A page refresh does not trigger another automatic import or send.
  - **Manual loadsheet:** preview and send planned weights, or enter ZFW, TOW and ramp fuel in Dispatch Release to preview and send crew weights. TOB and %MAC are marked unavailable rather than inferred.
  - **Cockpit format:** Hoppie loadsheets use compact `LABEL:VALUE` text, including for LevelUp/Zibo 737s, which reflow multiline telex. The EFB keeps the aligned preview.
  - **OOOI times:** OUT, OFF, ON and IN times are read from the crew's downlinks.
  - **Request poller:** the `hoppie-poller` container answers `WX`, `METAR` and `TAF` telexes sent to the ops station with a METAR and TAF.

## Stack

| Part | Tech |
| --- | --- |
| Backend | Go web service (`backend/cmd/web`): vAMSYS sign-in, the app shell and its `/ops/index.php` API, static files, and in-process METAR, TAF, international SIGMETs, airport coordinates and diversion candidates |
| Backend layout | `internal/core` holds pure flight and ACARS rules; `internal/kit` holds external clients and storage (Hoppie, vAMSYS, aviationweather.gov, OurAirports, OpenAIP, renderer, sessions, ACARS log); `internal/modules` holds the features that wire them to routes |
| Frontend | React 19, Vite, Tailwind 4, Radix UI (`ui/`, served from `/ops/ui/`) |
| OFP PDF | Private WeasyPrint renderer (`ops/ijv-efb-dispatch/`), shipped as the `pdf-renderer` service of this compose file |
| ACARS | The web service sends EFB uplinks; the `hoppie-poller` Go worker answers weather requests and records downlinks |

## Running it

```bash
printf "HOPPIE_LOGON=your-logon\nOFP_RENDER_TOKEN=\n" > .env   # see the table below
docker compose up -d --build
```

The EFB listens on `127.0.0.1:8081`. Put a reverse proxy with TLS in front of it.

The web service runs as UID 33 and keeps sessions for seven days on the `sessions` volume. International SIGMETs are cached for five minutes and OurAirports airport and runway catalogs for seven days. The last successful data is used if an upstream refresh fails.

| Variable | Default | Purpose |
| --- | --- | --- |
| `EFB_PORT` | `8081` | Local port |
| `VAMSYS_CLIENT_ID` | `867` | vAMSYS OAuth client |
| `VAMSYS_REDIRECT_URI` | `https://efb.ijvirtual.org/index.php` | OAuth callback |
| `ACARS_STAFF_INBOX_ENABLED` | `0` | Set to `1` after configuring vAMSYS to start routing free telexes to the staff Inbox; `0` keeps existing routing |
| `VAMSYS_OPS_CLIENT_ID` | empty | vAMSYS Operations client ID for booking airport details, live progress, and staff Inbox checks |
| `VAMSYS_OPS_CLIENT_SECRET` | empty | Secret for the Operations client; grant only `ops:read` |
| `VAMSYS_ACARS_STAFF_RANK_ID` | empty | Dedicated honorary rank that Orwell automatically assigns to staff and removes on revocation |
| `OFP_RENDER_URL` | `http://pdf-renderer:8502/render` | WeasyPrint renderer, the `pdf-renderer` service of this compose file; fixed in `compose.yaml`, not read from `.env` |
| `OFP_RENDER_TOKEN` | built-in internal token | Shared secret between the web service and `pdf-renderer` (32+ chars); the renderer has no host port, so the default is defence in depth |
| `HOPPIE_LOGON` | empty | IVAO Hoppie logon code; leave empty to disable IVAO |
| `HOPPIE_LOGON_VATSIM` | empty | Separate VATSIM Hoppie logon code; leave empty to disable VATSIM |
| `HOPPIE_STATION` | `IJVOPS` | Callsign that telexes are sent from |
| `OPENAIP_API_KEY` | empty | Enables the OpenAIP aviation overlay in Navlog. Create a key under API Clients in your OpenAIP profile and set it in the server's `.env`. |

Keep `.env` out of git. The Hoppie logon never reaches the browser.

Select the aircraft's IVAO or VATSIM network in Flight Folder before sending telexes. The choice is saved per dispatch. Until a network is selected, automatic ACARS messages (including the planned loadsheet after sign-in) are skipped; send the loadsheet manually after selecting. Each network uses its own poller and ACARS history.

To enable the Inbox, configure the vAMSYS Operations client and reserve the honorary rank exclusively for Orwell staff; do not award it manually to other pilots. Then set `ACARS_STAFF_INBOX_ENABLED=1` and recreate both Compose services. The EFB verifies current rank membership against the Operations API when opening or refreshing the Inbox. Staff with a session from before the Inbox update must sign out and sign in again with Hoppie enabled.

The optional Navlog overlay uses the [OpenAIP Tiles API](https://docs.openaip.net/?urls.primaryName=Tiles%20API) under [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/). The EFB serves the tiles through an authenticated endpoint and keeps the OpenAIP key server-side.

## Production deployment

Pushes to `main` on Gitea deploy to `naspad-server` through the repository runner labeled `ijv-efb-production`. The workflow passes the commit SHA to `/usr/local/sbin/deploy-ijv-efb`, installed from `docker/deploy.sh` by the server administrator. If that script changes, update the installed copy on the server before relying on the new behavior.

The script reads the local Gitea repository, builds the revision, and waits for Compose to report the services ready. It keeps using `/opt/ijv-efb/.env` and the existing `ijv-efb` project volumes and network. The last successful release is at `/opt/ijv-efb/current`. It then deploys the new EFB from `efb-next/` as the project `ijv-efb-next`, with the same `.env`; if that fails, the current EFB keeps the new revision and the new EFB goes back to the previous one.

## Development

```bash
cd ui
npm install
npm run dev
npm test
cd ../backend
go vet ./... && go test -race ./...
```

`backend/cmd/web` serves the EFB and `backend/cmd/hoppie-poller` runs the ACARS workflow.

Run one `hoppie-poller` replica per Hoppie station because each poll consumes the station's queued messages.

## License

[GNU General Public License v3.0](LICENSE).
