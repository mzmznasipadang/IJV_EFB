# EFB next

The new IJV EFB: the home page of all airlines (`home/`) and the vGIA app (`gia/`, served as `/gia/`). Static HTML, CSS and JavaScript without a build step or dependencies. For flight simulation only.

It is separate from the current EFB in this repository: own image, own compose project. Nothing in the root `compose.yaml` starts it.

```bash
cd efb-next
docker compose up -d --build   # http://127.0.0.1:8082
node --test                    # also runs while the image is built
```

To use the Operations client of the current EFB, start it with that `.env`:

```bash
docker compose --env-file /opt/ijv-efb/.env up -d --build
```

`server.mjs` serves the files and hands every request to `worker.mjs`, which relays public weather data and, with a key, reads vAMSYS.

| Variable | Default | Purpose |
| --- | --- | --- |
| `EFB_NEXT_PORT` | `8082` | Local port, put a reverse proxy with TLS in front |
| `VAMSYS_OPS_ID`, `VAMSYS_OPS_SECRET` | empty | vAMSYS Operations client for the live map, positions and aircraft log; `ops:read` is enough. Without them the names of the current EFB, `VAMSYS_OPS_CLIENT_ID` and `VAMSYS_OPS_CLIENT_SECRET`, are used |
| `VAMSYS_WRITE` | empty | `on` lets MCC staff set an aircraft in or out of service in vAMSYS; the client then needs write access too |
| `HOPPIE_LOGON`, `HOPPIE_LOGON_VATSIM` | empty | Hoppie codes of the airline for IVAO and VATSIM. All staff send and receive telexes with them, as `OCC` or under a sender name of their own; run one container only, each poll takes the messages from Hoppie |
| `HOPPIE_STATION` | `IJVOPS` | Station of the current EFB; staff cannot take it as sender name |

Pilot sign-in uses `VAMSYS_CLIENT` in `home/js/config.js`, the same vAMSYS client as the current EFB. The HTTPS address, with the slash at the end, must be registered there as redirect URI. Until then only the test mode on localhost can sign in.
