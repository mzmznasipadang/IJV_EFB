package openaip

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"ijvefb/internal/kit/openaip"
)

func TestTileValidatesCoordinatesAndProxiesPNG(t *testing.T) {
	const png = "\x89PNG\r\n\x1a\nDATA"
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("X-OpenAIP-API-Key") != "KEY" {
			w.WriteHeader(http.StatusForbidden)
			return
		}
		if r.URL.Path == "/5/31/0.png" {
			_, _ = w.Write([]byte(png))
			return
		}
		_, _ = w.Write([]byte("<html>not a tile</html>"))
	}))
	defer upstream.Close()
	handler := Handler{Client: openaip.Client{HTTP: upstream.Client(), BaseURL: upstream.URL, Key: "KEY"}}
	get := func(method, tile string) *httptest.ResponseRecorder {
		w := httptest.NewRecorder()
		handler.Tile(w, httptest.NewRequest(method, "/ops/index.php?openaip_tile="+tile, nil))
		return w
	}
	for _, tile := range []string{"1/0/0", "20/0/0", "2/4/0", "2/0/4", "5/32/0", "2/0", "2/0/0/0", "a/0/0", "2/-1/0", "002/0/0", "2/1234567/0"} {
		if w := get(http.MethodGet, tile); w.Code != http.StatusBadRequest {
			t.Errorf("tile %q = %d, want 400", tile, w.Code)
		}
	}
	if w := get(http.MethodPost, "5/31/0"); w.Code != http.StatusMethodNotAllowed || w.Header().Get("Allow") != "GET" {
		t.Fatalf("POST = %d Allow %q", w.Code, w.Header().Get("Allow"))
	}
	w := get(http.MethodGet, "5/31/0")
	if w.Code != http.StatusOK || w.Body.String() != png || w.Header().Get("Content-Type") != "image/png" ||
		w.Header().Get("X-Content-Type-Options") != "nosniff" || w.Header().Get("Cache-Control") != "private, max-age=3600" {
		t.Fatalf("tile = %d %v %q", w.Code, w.Header(), w.Body)
	}
	if w := get(http.MethodGet, "19/524287/524287"); w.Code != http.StatusBadGateway {
		t.Fatalf("non-PNG upstream = %d, want 502", w.Code)
	}
	handler.Client.Key = ""
	if w := get(http.MethodGet, "5/31/0"); w.Code != http.StatusServiceUnavailable {
		t.Fatalf("no key = %d, want 503", w.Code)
	}
}
