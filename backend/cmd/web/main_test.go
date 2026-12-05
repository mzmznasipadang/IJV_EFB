package main

import (
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"ijvefb/internal/modules/auth"
)

func newApp(t *testing.T) (http.Handler, *http.Cookie) {
	t.Helper()
	renderer := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("X-Render-Token") != "TOKEN" {
			w.WriteHeader(http.StatusForbidden)
			return
		}
		_, _ = w.Write([]byte("%PDF-1.7"))
	}))
	t.Cleanup(renderer.Close)
	env := map[string]string{
		"EFB_ROOT":         t.TempDir(),
		"SESSION_DIR":      t.TempDir(),
		"OFP_RENDER_URL":   renderer.URL,
		"OFP_RENDER_TOKEN": "TOKEN",
	}
	handler, sessions, err := app(func(key string) string { return env[key] })
	if err != nil {
		t.Fatal(err)
	}
	w := httptest.NewRecorder()
	if _, err := sessions.Create(w, auth.Session{Authenticated: true, PilotName: "Ada", PilotCallsign: "IJV001"}); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(env["EFB_ROOT"], "image_0.png"), []byte("png"), 0o644); err != nil {
		t.Fatal(err)
	}
	return handler, w.Result().Cookies()[0]
}

func request(handler http.Handler, method, target string, cookie *http.Cookie, body string) *httptest.ResponseRecorder {
	r := httptest.NewRequest(method, target, strings.NewReader(body))
	r.Header.Set("Content-Type", "application/json")
	if cookie != nil {
		r.AddCookie(cookie)
	}
	w := httptest.NewRecorder()
	handler.ServeHTTP(w, r)
	return w
}

func TestRoutesRequireSession(t *testing.T) {
	handler, _ := newApp(t)
	for _, target := range []string{"/ops/index.php", "/ops/index.php?sigmets=1", "/ops/index.php?flight_progress=IJV404", "/ops/index.php?vamsys_dispatch=1", "/ops/", "/acars/"} {
		if w := request(handler, http.MethodGet, target, nil, ""); w.Code != http.StatusFound || w.Header().Get("Location") != "/index.php" {
			t.Errorf("%s = %d %q, want 302 to /index.php", target, w.Code, w.Header().Get("Location"))
		}
	}
	if w := request(handler, http.MethodPost, "/ops/generate_pdf.php", nil, `{"general":{}}`); w.Code != http.StatusUnauthorized ||
		w.Body.String() != "Sign in to the EFB before generating a PDF." {
		t.Fatalf("PDF without session = %d %q", w.Code, w.Body)
	}
	for _, target := range []string{"/ops/hoppie.php", "/ops/vamsys.php", "/index.html", "/backend/go.mod"} {
		if w := request(handler, http.MethodGet, target, nil, ""); w.Code != http.StatusNotFound {
			t.Errorf("%s = %d, want 404", target, w.Code)
		}
	}
	if w := request(handler, http.MethodGet, "/image_0.png", nil, ""); w.Code != http.StatusOK || w.Body.String() != "png" {
		t.Fatalf("static image = %d", w.Code)
	}
}

func TestHealthcheckAndCrossSitePost(t *testing.T) {
	handler, cookie := newApp(t)
	if w := request(handler, http.MethodGet, "/healthz", nil, ""); w.Code != http.StatusOK || w.Body.String() != "ok\n" {
		t.Fatalf("healthz = %d %q", w.Code, w.Body)
	}
	r := httptest.NewRequest(http.MethodPost, "/ops/index.php?logout=1", nil)
	r.Header.Set("Origin", "https://attacker.example")
	r.AddCookie(cookie)
	w := httptest.NewRecorder()
	handler.ServeHTTP(w, r)
	if w.Code != http.StatusForbidden {
		t.Fatalf("cross-site POST = %d, want 403", w.Code)
	}
}

func TestOpsQueryKeys(t *testing.T) {
	handler, cookie := newApp(t)
	if w := request(handler, http.MethodGet, "/ops/index.php?vamsys_dispatch=1", cookie, ""); w.Code != http.StatusForbidden {
		t.Fatalf("booking lookup without pilot consent = %d %q", w.Code, w.Body)
	}
	if w := request(handler, http.MethodGet, "/ops/index.php?flight_progress=IJV404&number=404&from=WIII&to=WADD", cookie, ""); w.Code != http.StatusNoContent {
		t.Fatalf("flight progress without Operations credentials = %d %q", w.Code, w.Body)
	}
	// Invalid input is answered in-process without an upstream call.
	if w := request(handler, http.MethodGet, "/ops/index.php?proxy_weather=1&type=taf&icao=W!", cookie, ""); w.Code != http.StatusOK || w.Body.String() != "[]" {
		t.Fatalf("proxy_weather = %d %q", w.Code, w.Body)
	}
	if w := request(handler, http.MethodGet, "/ops/index.php?diversion_airports=1&lat=91&lon=0", cookie, ""); w.Code != http.StatusBadRequest ||
		!strings.Contains(w.Body.String(), "Invalid position or radius.") {
		t.Fatalf("diversion = %d %q", w.Code, w.Body)
	}
	if w := request(handler, http.MethodGet, "/ops/index.php?openaip_tile=1/0/0", cookie, ""); w.Code != http.StatusBadRequest {
		t.Fatalf("openaip_tile = %d", w.Code)
	}
	// Without a built UI the shell page reports the missing assets; a GET logout must not sign out.
	if w := request(handler, http.MethodGet, "/ops/index.php?logout=1", cookie, ""); w.Code != http.StatusServiceUnavailable {
		t.Fatalf("GET logout = %d, want the shell page", w.Code)
	}
	if w := request(handler, http.MethodPost, "/ops/index.php?logout=1", cookie, ""); w.Code != http.StatusFound || w.Header().Get("Location") != "/index.php" {
		t.Fatalf("POST logout = %d", w.Code)
	}
	if w := request(handler, http.MethodGet, "/ops/index.php", cookie, ""); w.Code != http.StatusFound {
		t.Fatalf("after logout = %d, want 302", w.Code)
	}
}

func TestGeneratePDF(t *testing.T) {
	handler, cookie := newApp(t)
	for _, body := range []string{"", "[]", `{"general":"x"}`, `{"general":null}`, `{"GENERAL":{}}`, `{"general":{}} trailing`} {
		if w := request(handler, http.MethodPost, "/ops/generate_pdf.php", cookie, body); w.Code != http.StatusBadRequest ||
			w.Body.String() != "Error: Payload mapping failed. Ensure dispatch is downlinked first." {
			t.Errorf("payload %q = %d %q", body, w.Code, w.Body)
		}
	}
	w := request(handler, http.MethodPost, "/ops/generate_pdf.php", cookie, `{"general":{"icao_airline":"IJV","flight_number":"12\"3/x"}}`)
	if w.Code != http.StatusOK || w.Body.String() != "%PDF-1.7" || w.Header().Get("Content-Type") != "application/pdf" ||
		w.Header().Get("Content-Disposition") != `inline; filename="IJV123x_Briefing.pdf"` {
		t.Fatalf("PDF = %d %v %q", w.Code, w.Header(), w.Body)
	}
	if w := request(handler, http.MethodPost, "/ops/generate_pdf.php", cookie, `{"general":{"flight_number":7}}`); w.Header().Get("Content-Disposition") != `inline; filename="FLIGHT7_Briefing.pdf"` {
		t.Fatalf("default filename = %q", w.Header().Get("Content-Disposition"))
	}
}
