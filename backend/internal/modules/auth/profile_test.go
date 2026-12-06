package auth

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func profileSetup(t *testing.T) (*Module, http.Handler, *http.Cookie) {
	t.Helper()
	module, _ := newModule(t, nil)
	w := httptest.NewRecorder()
	if _, err := module.Sessions.Create(w, Session{Authenticated: true, SimbriefID: "old", AcarsPref: "hoppie"}); err != nil {
		t.Fatal(err)
	}
	handler := module.Require(http.HandlerFunc(module.UpdateProfile), func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(http.StatusUnauthorized) })
	return module, handler, sessionCookie(t, w)
}

func postProfile(handler http.Handler, cookie *http.Cookie, method, body string) *httptest.ResponseRecorder {
	r := httptest.NewRequest(method, "/ops/index.php?profile=1", strings.NewReader(body))
	r.AddCookie(cookie)
	w := httptest.NewRecorder()
	handler.ServeHTTP(w, r)
	return w
}

func stored(t *testing.T, module *Module, cookie *http.Cookie) Session {
	t.Helper()
	r := httptest.NewRequest(http.MethodGet, "/", nil)
	r.AddCookie(cookie)
	_, s, _ := module.Sessions.Load(r)
	return s
}

func TestUpdateProfilePersistsAndClears(t *testing.T) {
	module, handler, cookie := profileSetup(t)
	w := postProfile(handler, cookie, http.MethodPost, `{"simbrief_id":"pilot.2","acars_pref":"none"}`)
	if w.Code != 200 || w.Header().Get("Cache-Control") != "no-store" || strings.TrimSpace(w.Body.String()) != `{"acars":false,"simbriefId":"pilot.2"}` {
		t.Fatalf("update = %d %q", w.Code, w.Body)
	}
	if s := stored(t, module, cookie); s.SimbriefID != "pilot.2" || s.AcarsPref != "none" {
		t.Fatalf("stored = %+v", s)
	}
	if w := postProfile(handler, cookie, http.MethodPost, `{"simbrief_id":""}`); w.Code != 200 {
		t.Fatalf("clear = %d", w.Code)
	}
	if s := stored(t, module, cookie); s.SimbriefID != "" || s.AcarsPref != "none" {
		t.Fatalf("after clear = %+v", s)
	}
}

func TestUpdateProfileRejectsBadInput(t *testing.T) {
	module, handler, cookie := profileSetup(t)
	for name, body := range map[string]string{
		"simbrief":  `{"simbrief_id":"bad id!"}`,
		"acars":     `{"acars_pref":"maybe"}`,
		"unknown":   `{"role":"admin"}`,
		"oversized": `{"simbrief_id":"` + strings.Repeat("a", 5000) + `"}`,
	} {
		if w := postProfile(handler, cookie, http.MethodPost, body); w.Code != http.StatusBadRequest {
			t.Errorf("%s = %d", name, w.Code)
		}
	}
	if s := stored(t, module, cookie); s.SimbriefID != "old" || s.AcarsPref != "hoppie" {
		t.Fatalf("rejected input changed session: %+v", s)
	}
}

func TestUpdateProfileRejectsGet(t *testing.T) {
	_, handler, cookie := profileSetup(t)
	if w := postProfile(handler, cookie, http.MethodGet, ""); w.Code != http.StatusMethodNotAllowed {
		t.Fatalf("GET = %d", w.Code)
	}
}
