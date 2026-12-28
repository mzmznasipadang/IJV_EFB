# EFB next

The new IJV EFB: the home page of all airlines (`home/`) and the vGIA app (`gia/`, served as `/gia/`). Static HTML, CSS and JavaScript without a build step or dependencies. For flight simulation only.

It is separate from the current EFB in this repository: own image, own compose project. Nothing in the root `compose.yaml` starts it; a push to `main` deploys it through `docker/deploy.sh`.

```bash
cd efb-next
docker compose up -d --build   # http://127.0.0.1:8082
node --test                    # also runs while the image is built
```

To use the Operations client of the current EFB, start it with that `.env`:

```bash
docker compose --env-file /opt/ijv-efb/.env up -d --build
```

`server.mjs` serves the files and hands every request to `worker.mjs`, which relays public weather data and, with a key, reads vAMSYS. The aircraft database of OCC is the only one, also for MCC and vGIA. Staff change it in OCC; it is kept in the volume `data` (`aircraft.json`), so include that volume in the backup. `data/ijv-aircraft.json` is the start for an empty volume only. `/api/aircraft` gives everything to staff and only what vGIA needs to pilots; keep the file out of `home/` and `gia/`, which are public. The logbook of the pilots (`logbook/<PIREP>.json.gz`: flight, flight plan and AML of every flight with a PIREP) and the records of FOQA (`safety.json`) are in the same volume.

| Variable | Default | Purpose |
| --- | --- | --- |
| `EFB_NEXT_PORT` | `8082` | Local port, put a reverse proxy with TLS in front |
| `VAMSYS_OPS_ID`, `VAMSYS_OPS_SECRET` | empty | vAMSYS Operations client for the live map, positions and aircraft log; `ops:read` is enough. Without them the names of the current EFB, `VAMSYS_OPS_CLIENT_ID` and `VAMSYS_OPS_CLIENT_SECRET`, are used |
| `VAMSYS_WRITE` | empty | `on` takes aircraft that are in the hangar or AOG in MCC out of service in vAMSYS, and back when MCC returns them to service, and writes the bonus points for Nav Log and AML to the PIREPs; the client then needs `ops:config:write` too |
| `SIMBRIEF_API_KEY` | empty | Key of the SimBrief API, given by SimBrief support on request. With it a flight plan is made at one click; without it the pilot presses Generate Flight in the SimBrief window |
| `HOPPIE_LOGON`, `HOPPIE_LOGON_VATSIM` | empty | Hoppie codes of the airline for IVAO and VATSIM. All staff send telexes with them, as `IJVOPS` or under a sender name they choose, and read the staff inbox of the current EFB (volume `ijv-efb_acars`, which must exist; its pollers need `ACARS_STAFF_INBOX_ENABLED=1`). Run one container only: it polls the chosen names, and Hoppie gives a message once |

Pilot sign-in uses `VAMSYS_CLIENT` in `home/js/config.js`, the same vAMSYS client as the current EFB. The HTTPS address, with the slash at the end, must be registered there as redirect URI. Until then only the test mode on localhost can sign in.
