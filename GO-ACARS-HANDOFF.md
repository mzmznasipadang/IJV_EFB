# IJV EFB Go ACARS handoff

**Status on 3 December 2026.** The Go poller is implemented in the working tree. The container build and live Hoppie check are pending. The changes have yet to be committed or deployed.

## What changed

The existing `hoppie-poller` service in [Compose](compose.yaml) now builds a Go worker from [backend/Dockerfile](backend/Dockerfile). It replaces the PHP CLI poller. The PHP web app still sends telexes from the EFB and serves ACARS history to the browser.

| Boundary | Code | Responsibility |
| --- | --- | --- |
| Entry point | [cmd/hoppie-poller](backend/cmd/hoppie-poller/main.go) | Reads station settings, starts the poll loop, and handles shutdown. Uses a 15-second HTTP timeout and a randomized 45–75 second delay between cycles. With `HOPPIE_LOGON` unset, the process idles. |
| Module | [ACARS poller](backend/internal/modules/acars/poller.go) | Records downlinks, including progress and OOOI, and replies to `WX`, `METAR`, and `TAF` telexes for up to three airports. |
| Kit | [Hoppie client](backend/internal/kit/hoppie/client.go), [weather client](backend/internal/kit/weather/client.go), [JSON log](backend/internal/kit/acarslog/log.go) | Handles external requests, protocol parsing, and storage. Hoppie rejection details redact the configured logon code. |
| Core | Deferred | Move a flight rule into Core once two Go modules use it. The poller currently needs no shared flight-domain package. |

The Go and [PHP](ops/hoppie.php) writers share `/var/lib/ijv-acars/<CALLSIGN>.json` on the existing `acars` volume. Each file retains the newest 50 entries with `time` (Unix seconds), `dir`, `type`, and `text`. Both writers take an exclusive lock on the file itself, and the PHP reader takes a shared lock. Keep that lock on the same inode while both writers are active. The Go container runs as UID/GID `33:33` to match the PHP service. The stored data requires no migration.

## Verification completed

- Go race tests and `go vet` passed. Fixtures cover weather replies, unavailable forecasts, progress downlinks, existing PHP history, concurrent appends, truncated log recovery, and Hoppie error redaction.
- The Linux/amd64 build produced a static binary. A local smoke test confirmed that the worker idles with no logon and exits on SIGTERM.
- All 34 frontend tests passed. Compose configuration validation and `git diff --check` passed.
- The image build stopped because the local Docker daemon was unavailable. Container startup, PHP and Go operating on the same mounted volume, and live upstream behavior still need verification.

Run the local checks from the repository root.

```sh
(cd backend && go test -race ./... && go vet ./...)
(cd ui && node --test src/*.test.js)
docker compose --env-file /dev/null config --quiet
```

## Where to resume

1. With Docker running, build the poller image and verify its runtime user, log directory permissions, and CA bundle. The smoke commands use a dedicated image tag and run with networking disabled.

   ```sh
   EFB_IMAGE_TAG=go-handoff-smoke docker compose --env-file /dev/null build hoppie-poller
   docker run --rm --network none --entrypoint sh ijv-efb-hoppie-poller:go-handoff-smoke -ec \
     'test "$(id -u):$(id -g)" = 33:33 && test -w /var/lib/ijv-acars && test -s /etc/ssl/certs/ca-certificates.crt'
   docker run --rm -it --network none -e HOPPIE_LOGON= ijv-efb-hoppie-poller:go-handoff-smoke
   ```

   The last command should print `HOPPIE_LOGON unset, poller idle` and exit on Ctrl-C.

2. Review `git status --short` and the diffs before packaging the change. The working tree already had Dockerfile build optimizations, a UI cache edit, and an untracked `.claude/` directory before the migration. The only change to the existing root Dockerfile in this work was removing the copy of the PHP poller. A push to `main` triggers the production flow described in the [README](README.md#production-deployment).
3. Verify the cutover using a dedicated test station or the existing service after replacement. **Run one poller per station** because each poll consumes the station's queued messages. Send `WX WIII` from a test callsign and confirm a weather reply, the new log entries in the EFB, and the previous history. Confirm that a progress downlink updates the EFB's OOOI display and that a web-sent telex still appears in the same log. If reverting to the previous release, reuse the existing ACARS volume.
4. Continue feature work after the poller is verified. Server-side SIGWX is the next ACARS candidate recorded in the [dispatch handoff](OFP-DISPATCH-HANDOFF.md#todo). If the next priority is moving the web backend to Go, start with the weather or SIGMET endpoint and preserve the response shape consumed by React.
