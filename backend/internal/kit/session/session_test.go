package session

import (
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

type data struct {
	Name string `json:"name"`
}

func request(t *testing.T, w *httptest.ResponseRecorder) *http.Request {
	t.Helper()
	cookies := w.Result().Cookies()
	if len(cookies) != 1 {
		t.Fatalf("want one cookie, got %v", cookies)
	}
	cookie := cookies[0]
	if cookie.Name != Cookie || cookie.Path != "/" || !cookie.HttpOnly || !cookie.Secure ||
		cookie.SameSite != http.SameSiteLaxMode || cookie.MaxAge != 604800 {
		t.Fatalf("cookie attributes = %+v", cookie)
	}
	r := httptest.NewRequest(http.MethodGet, "/", nil)
	r.AddCookie(cookie)
	return r
}

func TestCreateLoadUpdate(t *testing.T) {
	store := &Store[data]{Dir: t.TempDir()}
	w := httptest.NewRecorder()
	id, err := store.Create(w, data{Name: "A"})
	if err != nil {
		t.Fatal(err)
	}
	if info, err := os.Stat(filepath.Join(store.Dir, id)); err != nil || info.Mode().Perm() != 0o600 {
		t.Fatalf("session file %v, %v; want mode 0600", info, err)
	}
	r := request(t, w)
	if got, loaded, ok := store.Load(r); !ok || got != id || loaded.Name != "A" {
		t.Fatalf("Load = %q %+v %v", got, loaded, ok)
	}
	if err := store.Update(id, func(d *data) error { d.Name = "B"; return nil }); err != nil {
		t.Fatal(err)
	}
	if _, loaded, _ := store.Load(r); loaded.Name != "B" {
		t.Fatalf("update lost: %+v", loaded)
	}
}

func TestUnknownIDRejected(t *testing.T) {
	store := &Store[data]{Dir: t.TempDir()}
	for _, value := range []string{strings.Repeat("a", 64), "../../etc/passwd", "sess_abc"} {
		r := httptest.NewRequest(http.MethodGet, "/", nil)
		r.AddCookie(&http.Cookie{Name: Cookie, Value: value})
		if _, _, ok := store.Load(r); ok {
			t.Fatalf("adopted unissued ID %q", value)
		}
	}
	if err := store.Update(strings.Repeat("a", 64), func(*data) error { return nil }); !os.IsNotExist(err) {
		t.Fatalf("Update of unknown ID = %v", err)
	}
}

func TestRegenerateMovesData(t *testing.T) {
	store := &Store[data]{Dir: t.TempDir()}
	oldID, err := store.Create(httptest.NewRecorder(), data{Name: "A"})
	if err != nil {
		t.Fatal(err)
	}
	w := httptest.NewRecorder()
	newID, err := store.Regenerate(w, oldID, func(d *data) { d.Name += "B" })
	if err != nil || newID == oldID {
		t.Fatalf("Regenerate = %q, %v", newID, err)
	}
	if _, err := os.Stat(filepath.Join(store.Dir, oldID)); !os.IsNotExist(err) {
		t.Fatal("old session survived regeneration")
	}
	if id, loaded, ok := store.Load(request(t, w)); !ok || id != newID || loaded.Name != "AB" {
		t.Fatalf("Load after regenerate = %q %+v %v", id, loaded, ok)
	}
}

func TestExpiryAndCollect(t *testing.T) {
	store := &Store[data]{Dir: t.TempDir()}
	w := httptest.NewRecorder()
	id, err := store.Create(w, data{})
	if err != nil {
		t.Fatal(err)
	}
	fresh, err := store.Create(httptest.NewRecorder(), data{})
	if err != nil {
		t.Fatal(err)
	}
	legacy := filepath.Join(store.Dir, "sess_legacy")
	if err := os.WriteFile(legacy, nil, 0o600); err != nil {
		t.Fatal(err)
	}
	if err := os.Mkdir(filepath.Join(store.Dir, "keep"), 0o700); err != nil {
		t.Fatal(err)
	}
	old := time.Now().Add(-TTL - time.Minute)
	for _, path := range []string{filepath.Join(store.Dir, id), legacy, filepath.Join(store.Dir, "keep")} {
		if err := os.Chtimes(path, old, old); err != nil {
			t.Fatal(err)
		}
	}
	if _, _, ok := store.Load(request(t, w)); ok {
		t.Fatal("expired session loaded")
	}
	if err := store.Collect(); err != nil {
		t.Fatal(err)
	}
	entries, err := os.ReadDir(store.Dir)
	if err != nil {
		t.Fatal(err)
	}
	var names []string
	for _, entry := range entries {
		names = append(names, entry.Name())
	}
	if len(names) != 2 || !strings.Contains(strings.Join(names, " "), fresh) || !strings.Contains(strings.Join(names, " "), "keep") {
		t.Fatalf("after Collect: %v; want only %s and keep", names, fresh)
	}
}
