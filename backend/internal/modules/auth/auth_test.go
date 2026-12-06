package auth

import (
	"crypto/sha256"
	"encoding/base64"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"strings"
	"testing"

	"ijvefb/internal/kit/session"
	"ijvefb/internal/kit/vamsys"
)

const user = `{"data":{"id":7,"first_name":"Ada","last_name":"Lovelace","pilot":{"id":42,"username":"IJV001","airline_id":3}}}`

func newModule(t *testing.T, vamsysHandler http.HandlerFunc) (*Module, http.Handler) {
	t.Helper()
	server := httptest.NewServer(vamsysHandler)
	t.Cleanup(server.Close)
	module := &Module{
		Sessions:    &Store{Dir: t.TempDir()},
		Vamsys:      vamsys.Client{HTTP: server.Client(), BaseURL: server.URL},
		ClientID:    "867",
		RedirectURI: "https://efb.test/index.php",
		Root:        t.TempDir(),
	}
	mux := http.NewServeMux()
	module.Register(mux)
	return module, mux
}

func serve(handler http.Handler, method, target string, cookie *http.Cookie, form url.Values) *httptest.ResponseRecorder {
	var r *http.Request
	if form != nil {
		r = httptest.NewRequest(method, target, strings.NewReader(form.Encode()))
		r.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	} else {
		r = httptest.NewRequest(method, target, nil)
	}
	if cookie != nil {
		r.AddCookie(cookie)
	}
	w := httptest.NewRecorder()
	handler.ServeHTTP(w, r)
	return w
}

func sessionCookie(t *testing.T, w *httptest.ResponseRecorder) *http.Cookie {
	t.Helper()
	for _, cookie := range w.Result().Cookies() {
		if cookie.Name == session.Cookie {
			return cookie
		}
	}
	t.Fatalf("no session cookie in %v", w.Result().Header)
	return nil
}

// startLogin submits the login form and returns the session cookie and the state sent to vAMSYS.
func startLogin(t *testing.T, module *Module, handler http.Handler) (*http.Cookie, string) {
	t.Helper()
	w := serve(handler, http.MethodPost, "/index.php", nil, url.Values{"simbrief_id": {" pilot.1 "}, "acars_pref": {"hoppie"}})
	if w.Code != http.StatusSeeOther {
		t.Fatalf("login form = %d", w.Code)
	}
	cookie := sessionCookie(t, w)
	location, err := url.Parse(w.Header().Get("Location"))
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(location.RawQuery, "scope=identity%3Abasic%20pilot%3Aread%20flights%3Aread%20activities%3Aread") {
		t.Fatalf("authorize URL is not RFC 3986 encoded: %s", location)
	}
	query := location.Query()
	r := httptest.NewRequest(http.MethodGet, "/", nil)
	r.AddCookie(cookie)
	_, stored, ok := module.Sessions.Load(r)
	challenge := sha256.Sum256([]byte(stored.OAuthVerifier))
	if !ok || query.Get("code_challenge") != base64.RawURLEncoding.EncodeToString(challenge[:]) || query.Get("code_challenge_method") != "S256" {
		t.Fatalf("PKCE challenge does not match the stored verifier: %s", location)
	}
	return cookie, query.Get("state")
}

func TestCallbackRejectsStateMismatchAndConsumesState(t *testing.T) {
	module, handler := newModule(t, func(w http.ResponseWriter, r *http.Request) { t.Errorf("unexpected vAMSYS call %s", r.URL) })
	cookie, _ := startLogin(t, module, handler)
	w := serve(handler, http.MethodGet, "/index.php?code=abc&state=wrong", cookie, nil)
	if w.Code != http.StatusBadRequest || !strings.Contains(w.Body.String(), "has expired or is invalid") {
		t.Fatalf("mismatch = %d %q", w.Code, w.Body)
	}
	r := httptest.NewRequest(http.MethodGet, "/", nil)
	r.AddCookie(cookie)
	if _, stored, _ := module.Sessions.Load(r); stored.OAuthState != "" || stored.OAuthVerifier != "" {
		t.Fatalf("state survived a failed callback: %+v", stored)
	}
}

func TestCallbackSignsInWithNewSessionID(t *testing.T) {
	module, handler := newModule(t, func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/oauth/token":
			if r.FormValue("grant_type") != "authorization_code" || r.FormValue("code") != "abc" || r.FormValue("code_verifier") == "" {
				t.Errorf("token request form = %v", r.Form)
			}
			_, _ = w.Write([]byte(`{"access_token":"tok"}`))
		case "/api/v3/pilot/user":
			if r.Header.Get("Authorization") != "Bearer tok" {
				t.Errorf("user request without token")
			}
			_, _ = w.Write([]byte(user))
		default:
			http.NotFound(w, r)
		}
	})
	cookie, state := startLogin(t, module, handler)
	w := serve(handler, http.MethodGet, "/index.php?code=abc&state="+state, cookie, nil)
	if w.Code != http.StatusSeeOther || w.Header().Get("Location") != "/ops/index.php" {
		t.Fatalf("callback = %d %q %s", w.Code, w.Header().Get("Location"), w.Body)
	}
	signedIn := sessionCookie(t, w)
	if signedIn.Value == cookie.Value {
		t.Fatal("session ID was not regenerated")
	}
	if _, err := os.Stat(module.Sessions.Dir + "/" + cookie.Value); !os.IsNotExist(err) {
		t.Fatal("pre-login session file survived")
	}
	r := httptest.NewRequest(http.MethodGet, "/", nil)
	r.AddCookie(signedIn)
	_, stored, ok := module.Sessions.Load(r)
	if !ok || !stored.Authenticated || !stored.FreshLogin || stored.PilotName != "Ada Lovelace" || stored.PilotCallsign != "IJV001" ||
		stored.VamsysUserID != 7 || stored.VamsysPilotID != 42 || stored.VamsysAirlineID == nil || *stored.VamsysAirlineID != 3 ||
		stored.SimbriefID != "pilot.1" || stored.AcarsPref != "hoppie" {
		t.Fatalf("stored session = %+v", stored)
	}
	if w := serve(handler, http.MethodGet, "/", signedIn, nil); w.Code != http.StatusFound || w.Header().Get("Location") != "/ops/index.php" {
		t.Fatalf("signed-in login page = %d %q", w.Code, w.Header().Get("Location"))
	}
}

func TestCallbackReportsUnavailableVamsys(t *testing.T) {
	module, handler := newModule(t, func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusServiceUnavailable)
	})
	cookie, state := startLogin(t, module, handler)
	w := serve(handler, http.MethodGet, "/index.php?code=abc&state="+state, cookie, nil)
	if w.Code != http.StatusBadGateway || !strings.Contains(w.Body.String(), "vAMSYS is unavailable right now.") {
		t.Fatalf("unavailable = %d %q", w.Code, w.Body)
	}
}

func TestHealthcheckLeavesNoSession(t *testing.T) {
	module, handler := newModule(t, nil)
	r := httptest.NewRequest(http.MethodGet, "/", nil)
	r.Header.Set("X-EFB-Healthcheck", "1")
	w := httptest.NewRecorder()
	handler.ServeHTTP(w, r)
	entries, _ := os.ReadDir(module.Sessions.Dir)
	if w.Code != http.StatusOK || !strings.Contains(w.Body.String(), "Log in with vAMSYS") || len(w.Result().Cookies()) != 0 || len(entries) != 0 ||
		w.Header().Get("Referrer-Policy") != "no-referrer" {
		t.Fatalf("healthcheck = %d, cookies %v, %d session files", w.Code, w.Result().Cookies(), len(entries))
	}
}
