package shell

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"

	"ijvefb/internal/modules/auth"
)

func write(t *testing.T, path, data string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte(data), 0o644); err != nil {
		t.Fatal(err)
	}
}

func newShell(t *testing.T, pilot auth.Session) (http.Handler, *http.Cookie) {
	t.Helper()
	root := t.TempDir()
	write(t, filepath.Join(root, "ops/ui/.vite/manifest.json"), `{"src/main.jsx":{"file":"assets/main.js","css":["assets/main.css"]}}`)
	write(t, filepath.Join(root, "charts/Root.pdf"), "%PDF")
	write(t, filepath.Join(root, "charts/WIII/Jakarta.pdf"), "%PDF")
	write(t, filepath.Join(root, "charts/WIII/notes.txt"), "")
	write(t, filepath.Join(root, "charts/Empty/readme.txt"), "")
	module := &auth.Module{Sessions: &auth.Store{Dir: t.TempDir()}}
	w := httptest.NewRecorder()
	if _, err := module.Sessions.Create(w, pilot); err != nil {
		t.Fatal(err)
	}
	mux := http.NewServeMux()
	(&Module{Auth: module, Root: root, Hoppie: true}).Register(mux)
	return mux, w.Result().Cookies()[0]
}

func get(handler http.Handler, target string, cookie *http.Cookie) *httptest.ResponseRecorder {
	r := httptest.NewRequest(http.MethodGet, target, nil)
	if cookie != nil {
		r.AddCookie(cookie)
	}
	w := httptest.NewRecorder()
	handler.ServeHTTP(w, r)
	return w
}

var configScript = regexp.MustCompile(`(?s)<script id="efb-config" type="application/json">(.*?)</script>`)

func TestConfigCannotBreakOutOfScript(t *testing.T) {
	handler, cookie := newShell(t, auth.Session{
		Authenticated: true, PilotName: `</script><script>alert(1)</script>`, PilotCallsign: "IJV001", AcarsPref: "hoppie", FreshLogin: true,
	})
	w := get(handler, "/ops/index.php", cookie)
	body := w.Body.String()
	if w.Code != http.StatusOK || strings.Contains(body, "<script>alert(1)") {
		t.Fatalf("page = %d, breakout present:\n%s", w.Code, body)
	}
	match := configScript.FindStringSubmatch(body)
	if match == nil {
		t.Fatalf("no efb-config script:\n%s", body)
	}
	var config map[string]any
	if err := json.Unmarshal([]byte(match[1]), &config); err != nil {
		t.Fatalf("efb-config is not JSON: %v\n%s", err, match[1])
	}
	charts, _ := json.Marshal(config["charts"])
	if config["pilotName"] != "Capt. </script><script>alert(1)</script>" || config["acars"] != true || config["freshLogin"] != true ||
		string(charts) != `[{"files":[{"name":"Root","path":"/charts/Root.pdf"}],"folder":"General Library"},{"files":[{"name":"Jakarta","path":"/charts/WIII/Jakarta.pdf"}],"folder":"WIII"}]` {
		t.Fatalf("config = %v", config)
	}
	if checklists, _ := json.Marshal(config["checklists"]); string(checklists) != "[]" {
		t.Fatalf("missing checklists dir = %s, want []", checklists)
	}
	if again := configScript.FindStringSubmatch(get(handler, "/acars", cookie).Body.String()); again == nil || !strings.Contains(again[1], `"freshLogin":false`) {
		t.Fatal("fresh_login was not consumed by the first render")
	}
}

func TestOpsRequiresSession(t *testing.T) {
	handler, _ := newShell(t, auth.Session{})
	for _, target := range []string{"/ops/index.php?hoppie=1", "/ops/", "/acars"} {
		if w := get(handler, target, nil); w.Code != http.StatusFound || w.Header().Get("Location") != "/index.php" {
			t.Fatalf("%s = %d %q", target, w.Code, w.Header().Get("Location"))
		}
	}
}

func TestStaticServesFilesNotDirectories(t *testing.T) {
	handler, _ := newShell(t, auth.Session{})
	if w := get(handler, "/charts/WIII/Jakarta.pdf", nil); w.Code != http.StatusOK || w.Body.String() != "%PDF" {
		t.Fatalf("file = %d %q", w.Code, w.Body)
	}
	for _, target := range []string{"/charts/", "/charts/WIII", "/charts/WIII/", "/ops/ui/", "/charts/missing.pdf", "/ops/hoppie.php", "/README.md"} {
		if w := get(handler, target, nil); w.Code != http.StatusNotFound {
			t.Fatalf("%s = %d, want 404:\n%s", target, w.Code, w.Body)
		}
	}
}
