package auth

import (
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"ijvefb/internal/kit/vamsys"
)

func TestPilotRecords(t *testing.T) {
	const (
		pireps  = `{"data":[{"id":1,"departure_id":10,"arrival_id":11},{"id":2,"departure_id":10,"arrival_id":12}]}`
		rosters = `{"data":[{"id":5,"details":[{"departure":{"airport_id":10,"route_id":1},"arrival":{"airport_id":11}}]}]}`
		stats   = `{"data":{"pirep_count":7,"pireps_all_time":{"accepted":7}}}`
	)
	for _, tc := range []struct {
		name, kind, upstream string
		status               int
		want, absent         []string
		upstreamCalls        int32
	}{
		{"statistics", "statistics", stats, 200, []string{`{"data":{"pirep_count":7,"pireps_all_time":{"accepted":7}}}`}, []string{"airports"}, 1},
		{"logbook with failing airport", "logbook", pireps, 200, []string{`"10":{"icao_code":"WIII"`, `"11":{"icao_code":"WADD"`}, []string{`"12"`}, 1},
		{"roster legs", "roster", rosters, 200, []string{`"route_id":1`, `"10":{"icao_code":"WIII"`, `"11":{"icao_code":"WADD"`}, nil, 1},
		{"unknown kind", "bogus", "", 400, nil, nil, 0},
		{"legacy session", "logbook", pireps, 403, nil, nil, 0},
		{"upstream unavailable", "logbook", "", 502, nil, nil, 1},
	} {
		t.Run(tc.name, func(t *testing.T) {
			var calls atomic.Int32
			module, _ := newModule(t, func(w http.ResponseWriter, r *http.Request) {
				switch r.URL.Path {
				case "/oauth/token":
					_, _ = io.WriteString(w, `{"access_token":"operations-token"}`)
				case "/api/v3/pilot/statistics", "/api/v3/pilot/pireps", "/api/v3/pilot/rosters/personal":
					calls.Add(1)
					if r.Header.Get("Authorization") != "Bearer pilot-token" {
						t.Error("records must use the pilot token")
					}
					if tc.upstream == "" {
						w.WriteHeader(503)
					} else {
						_, _ = io.WriteString(w, tc.upstream)
					}
				case "/api/v3/operations/airports/10":
					_, _ = io.WriteString(w, `{"data":{"icao":"WIII"}}`)
				case "/api/v3/operations/airports/11":
					_, _ = io.WriteString(w, `{"data":{"icao":"WADD"}}`)
				case "/api/v3/operations/airports/12":
					w.WriteHeader(404)
				default:
					t.Errorf("unexpected path %s", r.URL.Path)
				}
			})
			module.OpsClientID, module.OpsSecret = "ops", "secret"
			pilot := Session{Authenticated: true, VamsysPilotID: 42, FlightToken: &vamsys.PilotToken{Access: "pilot-token", ExpiresIn: 3600}, FlightTokenAt: time.Now().Unix()}
			if tc.name == "legacy session" {
				pilot.FlightToken = nil
			}
			login := httptest.NewRecorder()
			if _, err := module.Sessions.Create(login, pilot); err != nil {
				t.Fatal(err)
			}
			handler := module.Require(http.HandlerFunc(module.PilotRecords), ToLogin)
			w := serve(handler, http.MethodGet, "/ops/index.php?vamsys_records="+tc.kind, sessionCookie(t, login), nil)
			if w.Code != tc.status || w.Header().Get("Cache-Control") != "no-store" || calls.Load() != tc.upstreamCalls {
				t.Fatalf("records: %d, %d upstream calls, %s", w.Code, calls.Load(), w.Body)
			}
			body := w.Body.String()
			for _, want := range tc.want {
				if !strings.Contains(body, want) {
					t.Errorf("body missing %s: %s", want, body)
				}
			}
			for _, absent := range append(tc.absent, "token") {
				if strings.Contains(body, absent) {
					t.Errorf("body must not contain %s: %s", absent, body)
				}
			}
		})
	}
}
