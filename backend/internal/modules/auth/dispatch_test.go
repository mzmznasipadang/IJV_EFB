package auth

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
	"time"

	"ijvefb/internal/kit/vamsys"
)

func TestBookedDispatch(t *testing.T) {
	const booking = `{"data":[{"id":19,"pilot_id":42,"departure_id":10,"arrival_id":11,"flight_number":"404"}]}`
	for _, tc := range []struct {
		name, bookings, ofp, want string
		status                    int
	}{
		{"linked OFP", booking, `{"data":{"ofp_data":{"origin":{"icao_code":"WIII"},"destination":{"icao_code":"WADD"}}}}`, `"ofp":{"origin"`, 200},
		{"booking only", booking, "", `"destination":{"icao_code":"WADD"`, 200},
		{"no booking", `{"data":[]}`, "", "", 404},
		{"different pilot", strings.Replace(booking, `"pilot_id":42`, `"pilot_id":43`, 1), "", "", 502},
		{"expired token", booking, "", `"origin":{"icao_code":"WIII"`, 200},
		{"legacy session", "", "", "", 403},
	} {
		t.Run(tc.name, func(t *testing.T) {
			module, _ := newModule(t, func(w http.ResponseWriter, r *http.Request) {
				switch r.URL.Path {
				case "/oauth/token":
					switch r.FormValue("grant_type") {
					case "refresh_token":
						if tc.name != "expired token" || r.FormValue("refresh_token") != "refresh-old" {
							t.Error("unexpected refresh grant")
						}
						_, _ = io.WriteString(w, `{"access_token":"pilot-token","refresh_token":"refresh-new","expires_in":3600}`)
					case "client_credentials":
						_, _ = io.WriteString(w, `{"access_token":"operations-token"}`)
					default:
						t.Error("unexpected token grant")
					}
				case "/api/v3/pilot/bookings":
					if r.Header.Get("Authorization") != "Bearer pilot-token" || r.URL.Query().Get("filter[status]") != "current" {
						t.Error("booking list must be scoped to the signed-in pilot's current bookings")
					}
					_, _ = io.WriteString(w, tc.bookings)
				case "/api/v3/pilot/bookings/19/simbrief":
					if tc.status != 200 || r.Header.Get("Authorization") != "Bearer pilot-token" {
						t.Error("looked up an OFP without a verified booking")
					}
					if tc.ofp == "" {
						w.WriteHeader(404)
					} else {
						_, _ = io.WriteString(w, tc.ofp)
					}
				case "/api/v3/operations/airports/10", "/api/v3/operations/airports/11":
					if r.Header.Get("Authorization") != "Bearer operations-token" || tc.ofp != "" {
						t.Error("airport lookup must only enrich a booking without an OFP")
					}
					if strings.HasSuffix(r.URL.Path, "/10") {
						_, _ = io.WriteString(w, `{"data":{"icao":"WIII"}}`)
					} else {
						_, _ = io.WriteString(w, `{"data":{"icao":"WADD"}}`)
					}
				default:
					t.Errorf("unexpected path %s", r.URL.Path)
				}
			})
			module.OpsClientID, module.OpsSecret = "ops", "secret"
			pilot := Session{Authenticated: true, VamsysPilotID: 42, FlightToken: &vamsys.PilotToken{Access: "pilot-token", ExpiresIn: 3600}, FlightTokenAt: time.Now().Unix()}
			switch tc.name {
			case "expired token":
				pilot.FlightToken = &vamsys.PilotToken{Access: "stale-token", Refresh: "refresh-old", ExpiresIn: 3600}
				pilot.FlightTokenAt -= 7200
			case "legacy session":
				pilot.FlightToken = nil
			}
			login := httptest.NewRecorder()
			if _, err := module.Sessions.Create(login, pilot); err != nil {
				t.Fatal(err)
			}
			cookie := sessionCookie(t, login)
			handler := module.Require(http.HandlerFunc(module.BookedDispatch), ToLogin)
			w := serve(handler, http.MethodGet, "/ops/index.php?vamsys_dispatch=1", cookie, nil)
			if w.Code != tc.status || w.Header().Get("Cache-Control") != "no-store" || !strings.Contains(w.Body.String(), tc.want) {
				t.Fatalf("booking endpoint: %d %s", w.Code, w.Body)
			}
			if tc.status == 200 && (!json.Valid(w.Body.Bytes()) || strings.Contains(w.Body.String(), "token")) {
				t.Fatalf("invalid booking response: %s", w.Body)
			}
			if tc.name == "expired token" {
				// The next request uses the saved access token, not the rotated refresh token.
				if w = serve(handler, http.MethodGet, "/ops/index.php?vamsys_dispatch=1", cookie, nil); w.Code != 200 {
					t.Fatalf("second dispatch lookup = %d", w.Code)
				}
			}
		})
	}
}

func TestLoginWithoutSimBriefAsksForBookingAccess(t *testing.T) {
	_, handler := newModule(t, func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/oauth/token":
			_, _ = io.WriteString(w, `{"access_token":"pilot-token","expires_in":3600}`)
		case "/api/v3/pilot/user":
			_, _ = io.WriteString(w, user)
		default:
			t.Errorf("unexpected OAuth request %s", r.URL.Path)
		}
	})
	w := serve(handler, http.MethodPost, "/index.php", nil, url.Values{"simbrief_id": {""}})
	location, err := url.Parse(w.Header().Get("Location"))
	if w.Code != http.StatusSeeOther || err != nil || location.Query().Get("scope") != "identity:basic pilot:read flights:read activities:read" {
		t.Fatalf("booking scope was not requested: %s", location)
	}
	callback := serve(handler, http.MethodGet, "/index.php?code=abc&state="+location.Query().Get("state"), sessionCookie(t, w), nil)
	if callback.Code != http.StatusSeeOther {
		t.Fatalf("OAuth callback = %d", callback.Code)
	}
}
