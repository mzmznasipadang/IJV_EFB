package acars

import (
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"

	"ijvefb/internal/kit/acarslog"
	"ijvefb/internal/kit/hoppie"
	"ijvefb/internal/kit/vamsys"
	"ijvefb/internal/modules/auth"
)

const staffProfile = `{"data":{"id":42,"user_id":7,"airline_id":3,"honorary_rank_id":5,"airline_ban":false,"platform_ban":false,` +
	`"permanent_remove":false,"frozen_date":null,"deleted_at":null}}`

type fakeHoppie struct {
	mu    sync.Mutex
	reply string
	sent  []string // "to:packet"
}

func (fake *fakeHoppie) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	fake.mu.Lock()
	defer fake.mu.Unlock()
	if r.FormValue("logon") != "SECRET" || r.FormValue("from") != "IJVOPS" || r.FormValue("type") != "telex" {
		http.Error(w, "bad form", http.StatusBadRequest)
		return
	}
	fake.sent = append(fake.sent, r.FormValue("to")+":"+r.FormValue("packet"))
	_, _ = w.Write([]byte(fake.reply))
}

func (fake *fakeHoppie) count() int {
	fake.mu.Lock()
	defer fake.mu.Unlock()
	return len(fake.sent)
}

type rig struct {
	web    Web
	hoppie *fakeHoppie
	module *auth.Module
}

func newRig(t *testing.T, vamsysHandler http.HandlerFunc) *rig {
	t.Helper()
	fake := &fakeHoppie{reply: "ok"}
	hoppieServer := httptest.NewServer(fake)
	t.Cleanup(hoppieServer.Close)
	vamsysServer := httptest.NewServer(vamsysHandler)
	t.Cleanup(vamsysServer.Close)
	return &rig{
		web: Web{
			Hoppie: hoppie.Client{HTTP: hoppieServer.Client(), URL: hoppieServer.URL, Station: "IJVOPS", Logon: "SECRET"},
			Log:    acarslog.JSONLog{Dir: t.TempDir()},
			Staff:  Staff{Vamsys: vamsys.Client{HTTP: vamsysServer.Client(), BaseURL: vamsysServer.URL}, ClientID: "ops", Secret: "s", RankID: 5},
		},
		hoppie: fake,
		module: &auth.Module{Sessions: &auth.Store{Dir: t.TempDir()}},
	}
}

// pilot signs a session in and returns its cookie.
func (rig *rig) pilot(t *testing.T, acarsPref string) *http.Cookie {
	t.Helper()
	airline := int64(3)
	w := httptest.NewRecorder()
	session := auth.Session{Authenticated: true, VamsysUserID: 7, VamsysPilotID: 42, VamsysAirlineID: &airline, AcarsPref: acarsPref}
	if _, err := rig.module.Sessions.Create(w, session); err != nil {
		t.Fatal(err)
	}
	return w.Result().Cookies()[0]
}

func (rig *rig) do(handler http.HandlerFunc, cookie *http.Cookie, method, contentType, body string) *httptest.ResponseRecorder {
	r := httptest.NewRequest(method, "/ops/index.php?x=1&callsign=ijv123", strings.NewReader(body))
	r.Header.Set("Content-Type", contentType)
	r.AddCookie(cookie)
	w := httptest.NewRecorder()
	rig.module.Require(handler, auth.ToLogin).ServeHTTP(w, r)
	return w
}

func expect(t *testing.T, w *httptest.ResponseRecorder, status int, body string) {
	t.Helper()
	if w.Code != status || w.Body.String() != body {
		t.Fatalf("got %d %s, want %d %s", w.Code, w.Body, status, body)
	}
}

func TestTelexValidatesRateLimitsAndLogs(t *testing.T) {
	rig := newRig(t, nil)
	cookie := rig.pilot(t, "none")
	telex := func(contentType, body string) *httptest.ResponseRecorder {
		return rig.do(rig.web.Telex, cookie, http.MethodPost, contentType, body)
	}
	expect(t, telex("text/plain", `{"to":"IJV123","text":"HI"}`), http.StatusUnsupportedMediaType, `{"error":"Telex requires a JSON request."}`)
	for _, body := range []string{`{"to":"AB","text":"HI"}`, `{"to":"ijvops","text":"HI"}`, `{"to":"IJV123","text":"A{B"}`, `{"to":"IJV123"}`, `{"to":`} {
		expect(t, telex("application/json", body), http.StatusBadRequest, `{"error":"Invalid callsign or message."}`)
	}
	if rig.hoppie.count() != 0 {
		t.Fatal("an invalid telex reached Hoppie")
	}

	expect(t, telex("application/json; charset=utf-8", `{"to":" ijv123 ","text":"hello\n  world"}`), http.StatusOK, `{"ok":true}`)
	expect(t, telex("application/json", `{"to":"IJV123","text":"AGAIN"}`), http.StatusTooManyRequests, `{"error":"Wait a few seconds before sending another telex."}`)
	if rig.hoppie.count() != 1 || rig.hoppie.sent[0] != "IJV123:HELLO WORLD" {
		t.Fatalf("Hoppie received %v", rig.hoppie.sent)
	}
	history := rig.do(rig.web.Telex, cookie, http.MethodGet, "", "")
	if history.Code != http.StatusOK || !strings.Contains(history.Body.String(), `"dir":"up","type":"telex","text":"HELLO WORLD"`) {
		t.Fatalf("history = %d %s", history.Code, history.Body)
	}
}

func TestTelexReportsHoppieRejectionAndStillCounts(t *testing.T) {
	rig := newRig(t, nil)
	rig.hoppie.reply = "error {callsign SECRET not online}"
	cookie := rig.pilot(t, "none")
	send := func() *httptest.ResponseRecorder {
		return rig.do(rig.web.Telex, cookie, http.MethodPost, "application/json", `{"to":"IJV123","text":"HI"}`)
	}
	expect(t, send(), http.StatusBadGateway, `{"error":"error {callsign [redacted] not online}"}`)
	expect(t, send(), http.StatusTooManyRequests, `{"error":"Wait a few seconds before sending another telex."}`)
	if _, err := os.Stat(filepath.Join(rig.web.Log.Dir, "IJV123.json")); !os.IsNotExist(err) {
		t.Fatal("a rejected telex was logged")
	}
}

func TestTelexNeedsLogon(t *testing.T) {
	rig := newRig(t, nil)
	rig.web.Hoppie.Logon = ""
	expect(t, rig.do(rig.web.Telex, rig.pilot(t, "hoppie"), http.MethodGet, "", ""), http.StatusServiceUnavailable,
		`{"error":"Hoppie ACARS is not configured on this EFB."}`)
}

func TestInboxStaffGateAndReplies(t *testing.T) {
	var vamsysDown bool
	rig := newRig(t, func(w http.ResponseWriter, r *http.Request) {
		switch {
		case vamsysDown:
			w.WriteHeader(http.StatusServiceUnavailable)
		case r.URL.Path == "/oauth/token" && r.FormValue("scope") == "ops:read":
			_, _ = w.Write([]byte(`{"access_token":"ops"}`))
		case r.URL.Path == "/api/v3/operations/pilots/42" && r.Header.Get("Authorization") == "Bearer ops":
			_, _ = w.Write([]byte(staffProfile))
		default:
			http.NotFound(w, r)
		}
	})
	if err := rig.web.Log.AppendInbox(acarslog.InboxMessage{Time: 1, From: "IJV123", Text: "HELLO OPS"}); err != nil {
		t.Fatal(err)
	}
	staff := rig.pilot(t, "hoppie")
	inbox := rig.web.Inbox

	expect(t, rig.do(inbox, rig.pilot(t, "none"), http.MethodGet, "", ""), http.StatusForbidden, `{"error":"Staff access required."}`)
	expect(t, rig.do(inbox, staff, http.MethodDelete, "", ""), http.StatusMethodNotAllowed, `{"error":"Method not allowed."}`)

	w := rig.do(inbox, staff, http.MethodGet, "", "")
	expect(t, w, http.StatusOK, `[{"time":1,"from":"IJV123","text":"HELLO OPS"}]`)
	if w.Header().Get("Cache-Control") != "no-store" {
		t.Fatal("inbox may be cached")
	}
	expect(t, rig.do(inbox, staff, http.MethodPost, "application/json", `{"to":"IJV999","text":"HI"}`), http.StatusConflict,
		`{"error":"That sender is no longer in the Inbox. Cancel the reply and refresh."}`)
	expect(t, rig.do(inbox, staff, http.MethodPost, "application/json", `{"to":"IJV123","text":"HI","network":"vatsim"}`), http.StatusBadRequest,
		`{"error":"Invalid or unavailable ACARS network."}`)
	expect(t, rig.do(inbox, staff, http.MethodPost, "application/json", `{"to":"IJV123","text":"roger"}`), http.StatusOK, `{"ok":true}`)
	if rig.hoppie.count() != 1 || rig.hoppie.sent[0] != "IJV123:ROGER" {
		t.Fatalf("Hoppie received %v", rig.hoppie.sent)
	}
	if _, err := os.Stat(filepath.Join(rig.web.Log.Dir, "IJV123.json")); !os.IsNotExist(err) {
		t.Fatal("a staff reply was logged to callsign history")
	}

	vamsysDown = true
	expect(t, rig.do(inbox, staff, http.MethodGet, "", ""), http.StatusServiceUnavailable, `{"error":"Could not verify staff access with vAMSYS."}`)
}
func TestTelexRoutesNetworksWithoutMixingHistory(t *testing.T) {
	rig := newRig(t, nil)
	other := &fakeHoppie{reply: "ok"}
	server := httptest.NewServer(other)
	defer server.Close()
	rig.web.Vatsim = hoppie.Client{HTTP: server.Client(), URL: server.URL, Station: "IJVOPS", Logon: "SECRET"}
	cookie := rig.pilot(t, "hoppie")
	post := func(body string) *httptest.ResponseRecorder {
		return rig.do(rig.web.Telex, cookie, http.MethodPost, "application/json", body)
	}
	expect(t, post(`{"to":"IJV123","text":"HI","network":"unknown"}`), http.StatusBadRequest, `{"error":"Invalid or unavailable ACARS network."}`)
	expect(t, post(`{"to":"IJV123","text":"HI","network":"vatsim"}`), http.StatusOK, `{"ok":true}`)
	if rig.hoppie.count() != 0 || other.count() != 1 {
		t.Fatalf("wrong network: IVAO %v, VATSIM %v", rig.hoppie.sent, other.sent)
	}
	ivao := rig.do(rig.web.Telex, cookie, http.MethodGet, "", "")
	if ivao.Body.String() != "[]" {
		t.Fatalf("IVAO history = %s", ivao.Body.String())
	}
	r := httptest.NewRequest(http.MethodGet, "/ops/index.php?hoppie=1&callsign=IJV123&network=vatsim", nil)
	r.AddCookie(cookie)
	w := httptest.NewRecorder()
	rig.module.Require(http.HandlerFunc(rig.web.Telex), auth.ToLogin).ServeHTTP(w, r)
	if w.Code != http.StatusOK || !strings.Contains(w.Body.String(), `"text":"HI"`) {
		t.Fatalf("VATSIM history = %d %s", w.Code, w.Body.String())
	}
}
