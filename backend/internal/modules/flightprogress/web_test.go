package flightprogress

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"ijvefb/internal/kit/vamsys"
	"ijvefb/internal/modules/auth"
)

func TestDashboardProgress(t *testing.T) {
	const target = "/ops/index.php?flight_progress=ijv404&number=404&from=wiii&to=wadd"
	const ownFlight = `{"bookingId":17,"pilot":{"username":"IJV001"},"booking":{"callsign":"GIA40A","flightNumber":"404"},"departureAirport":{"icao":"WIII"},"arrivalAirport":{"icao":"WADD"},"progress":{"currentPhase":"Cruising","routeDistance":500,"distanceRemaining":125,"eta":"2026-12-05T17:15:00Z"}}`
	const ownBooking = `{"data":{"id":17,"pilot_id":42,"deleted_at":null}}`
	sessions := &auth.Store{Dir: t.TempDir()}
	login := httptest.NewRecorder()
	if _, err := sessions.Create(login, auth.Session{Authenticated: true, VamsysPilotID: 42, PilotCallsign: "IJV001"}); err != nil {
		t.Fatal(err)
	}
	for _, tc := range []struct {
		name, url, mapRows, booking string
		status                      int
		percent                     *int
	}{
		{"own flight", target, ownFlight, ownBooking, 200, new(75)},
		{"missing distance", target, strings.Replace(ownFlight, `"distanceRemaining":125`, `"distanceRemaining":null`, 1), ownBooking, 200, nil},
		{"zero remaining", target, strings.Replace(ownFlight, `"distanceRemaining":125`, `"distanceRemaining":0`, 1), ownBooking, 200, new(100)},
		{"wrong destination", strings.Replace(target, "wadd", "warr", 1), ownFlight, "", 204, nil},
		{"different flight", strings.ReplaceAll(target, "404", "405"), ownFlight, "", 204, nil},
		{"different callsign", target, strings.Replace(ownFlight, "IJV001", "IJV002", 1), "", 204, nil},
		{"booking belongs to another pilot", target, ownFlight, strings.Replace(ownBooking, `"pilot_id":42`, `"pilot_id":99`, 1), 204, nil},
		{"ambiguous match", target, ownFlight + "," + strings.Replace(ownFlight, `"bookingId":17`, `"bookingId":18`, 1), "", 204, nil},
		{"no active flight", target, "", "", 204, nil},
		{"vAMSYS down", target, "unavailable", "", 502, nil},
		{"invalid route", strings.Replace(target, "wadd", "bad", 1), "", "", 400, nil},
	} {
		t.Run(tc.name, func(t *testing.T) {
			upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				if r.URL.Path != "/oauth/token" && r.Header.Get("Authorization") != "Bearer ops-token" {
					t.Error("missing Operations authorization")
				}
				switch r.URL.Path {
				case "/oauth/token":
					if tc.status == 400 || r.Method != http.MethodPost || r.FormValue("scope") != "ops:read" {
						t.Error("unexpected token request")
					}
					_, _ = io.WriteString(w, `{"access_token":"ops-token"}`)
				case "/api/v3/operations/flight-map":
					if tc.mapRows == "unavailable" {
						w.WriteHeader(http.StatusServiceUnavailable)
						return
					}
					_, _ = fmt.Fprintf(w, `{"data":[%s]}`, tc.mapRows)
				case "/api/v3/operations/bookings/17":
					if tc.booking == "" {
						t.Error("looked up a booking that did not match")
					}
					_, _ = io.WriteString(w, tc.booking)
				default:
					t.Errorf("unexpected API path %q", r.URL.Path)
					w.WriteHeader(http.StatusNotFound)
				}
			}))
			defer upstream.Close()
			web := Web{Vamsys: vamsys.Client{HTTP: upstream.Client(), BaseURL: upstream.URL}, ClientID: "ops", Secret: "secret"}
			r := httptest.NewRequest(http.MethodGet, tc.url, nil)
			r.AddCookie(login.Result().Cookies()[0])
			w := httptest.NewRecorder()
			(&auth.Module{Sessions: sessions}).Require(http.HandlerFunc(web.Get), auth.ToLogin).ServeHTTP(w, r)
			if w.Code != tc.status || w.Header().Get("Cache-Control") != "no-store" {
				t.Fatalf("status = %d, body %q", w.Code, w.Body)
			}
			if tc.status != 200 {
				if w.Body.Len() != 0 {
					t.Fatalf("non-success response exposed telemetry: %s", w.Body)
				}
				return
			}
			expectedETA := time.Date(2026, 12, 5, 17, 15, 0, 0, time.UTC).Unix()
			var live vamsys.FlightProgress
			if err := json.Unmarshal(w.Body.Bytes(), &live); err != nil || live.Phase != "Cruising" || live.ETA != expectedETA ||
				(live.Percent == nil) != (tc.percent == nil) || (tc.percent != nil && *live.Percent != *tc.percent) {
				t.Fatalf("unexpected progress: %s (%v)", w.Body, err)
			}
			if strings.Contains(w.Body.String(), "IJV001") || strings.Contains(w.Body.String(), "ops-token") {
				t.Fatalf("private fields leaked: %s", w.Body)
			}
		})
	}
}
