// Package shell serves the signed-in EFB: the app page, its /ops/index.php query routes, and the static files.
package shell

import (
	"bytes"
	_ "embed"
	"html/template"
	"io"
	"log"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"

	"ijvefb/internal/kit/vite"
	"ijvefb/internal/modules/auth"
)

var (
	//go:embed app.html
	appHTML string
	appPage = template.Must(template.New("app").Parse(appHTML))
)

// Route is one /ops/index.php?<key> endpoint.
type Route struct {
	Keys    []string // all must be in the query, like PHP's isset
	Method  string   // empty matches any method
	Handler http.HandlerFunc
}

type Module struct {
	Auth            *auth.Module
	Root            string  // web root
	Ops             []Route // first match wins; no match renders the app page
	Hoppie          bool    // a Hoppie logon is configured
	InboxConfigured bool
	LiveProgress    bool
	OpenAIP         bool
}

func (module *Module) Register(mux *http.ServeMux) {
	app := module.Auth.Require(http.HandlerFunc(module.dispatch), auth.ToLogin)
	for _, pattern := range []string{"/ops/index.php", "/ops/{$}", "/acars", "/acars/{$}"} {
		mux.Handle(pattern, app)
	}
	for _, pattern := range []string{"/charts/", "/checklists/", "/login-bg/", "/ops/ui/", "/image_0.png", "/og-image.jpg"} {
		mux.HandleFunc("GET "+pattern, module.static)
	}
}

func (module *Module) dispatch(w http.ResponseWriter, r *http.Request) {
	query := r.URL.Query()
	for _, route := range module.Ops {
		if route.matches(r.Method, query) {
			route.Handler(w, r)
			return
		}
	}
	module.page(w, r)
}

func (route Route) matches(method string, query url.Values) bool {
	if route.Method != "" && route.Method != method {
		return false
	}
	for _, key := range route.Keys {
		if !query.Has(key) {
			return false
		}
	}
	return true
}

type file struct {
	Name string `json:"name"`
	Path string `json:"path"`
}

type folder struct {
	Folder string `json:"folder"`
	Files  []file `json:"files"`
}

// config is the efb-config JSON the UI boots from.
type config struct {
	PilotName            string   `json:"pilotName"`
	PilotCallsign        string   `json:"pilotCallsign"`
	SimbriefID           string   `json:"simbriefId"`
	FreshLogin           bool     `json:"freshLogin"`
	Acars                bool     `json:"acars"`
	AcarsPref            string   `json:"acarsPref"`
	VamsysPilotID        int64    `json:"vamsysPilotId"`
	AcarsInboxConfigured bool     `json:"acarsInboxConfigured"`
	LiveProgress         bool     `json:"liveProgress"`
	OpenAIPAvailable     bool     `json:"openAipAvailable"`
	Charts               []folder `json:"charts"`
	Checklists           []folder `json:"checklists"`
}

func (module *Module) page(w http.ResponseWriter, r *http.Request) {
	pilot := auth.FromContext(r.Context())
	entry, ok := vite.MainEntry(module.Root)
	if !ok {
		w.WriteHeader(http.StatusServiceUnavailable)
		_, _ = io.WriteString(w, "The EFB frontend assets are missing. Build and deploy the Docker image to install them.")
		return
	}
	// The welcome shows once per sign-in.
	if pilot.FreshLogin {
		if err := pilot.Update(func(s *auth.Session) error { s.FreshLogin = false; return nil }); err != nil {
			log.Printf("consume fresh_login: %v", err)
		}
	}
	view := struct {
		Entry  vite.Entry
		Config config // html/template JSON-encodes it with <, > and & escaped, so it cannot close the script
	}{entry, config{
		PilotName:            "Capt. " + pilot.PilotName,
		PilotCallsign:        pilot.PilotCallsign,
		SimbriefID:           pilot.SimbriefID,
		FreshLogin:           pilot.FreshLogin,
		Acars:                pilot.AcarsPref == "hoppie" && module.Hoppie,
		AcarsPref:            pilot.AcarsPref,
		VamsysPilotID:        pilot.VamsysPilotID,
		AcarsInboxConfigured: module.InboxConfigured,
		LiveProgress:         module.LiveProgress,
		OpenAIPAvailable:     module.OpenAIP,
		Charts:               scan(module.Root, "charts"),
		Checklists:           scan(module.Root, "checklists"),
	}}
	var body bytes.Buffer
	if err := appPage.Execute(&body, view); err != nil {
		log.Printf("render app page: %v", err)
		w.WriteHeader(http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	_, _ = body.WriteTo(w)
}

// scan lists each subfolder's PDFs, led by a "General Library" of the PDFs at the top level.
func scan(root, dir string) []folder {
	tree := []folder{}
	entries, err := os.ReadDir(filepath.Join(root, dir))
	if err != nil {
		return tree
	}
	for _, entry := range entries {
		name := entry.Name()
		if info, err := os.Stat(filepath.Join(root, dir, name)); strings.HasPrefix(name, ".") || err != nil || !info.IsDir() {
			continue
		}
		if files := pdfs(root, dir+"/"+name); len(files) > 0 {
			tree = append(tree, folder{Folder: name, Files: files})
		}
	}
	if files := pdfs(root, dir); len(files) > 0 {
		tree = append([]folder{{Folder: "General Library", Files: files}}, tree...)
	}
	return tree
}

func pdfs(root, dir string) []file {
	entries, _ := os.ReadDir(filepath.Join(root, dir))
	var files []file
	for _, entry := range entries {
		if name := entry.Name(); !strings.HasPrefix(name, ".") && strings.HasSuffix(name, ".pdf") {
			files = append(files, file{Name: strings.TrimSuffix(name, ".pdf"), Path: "/" + dir + "/" + name})
		}
	}
	return files
}

// static serves regular files only: no directory listings.
func (module *Module) static(w http.ResponseWriter, r *http.Request) {
	served, err := os.OpenInRoot(module.Root, strings.TrimPrefix(r.URL.Path, "/"))
	if err != nil {
		http.NotFound(w, r)
		return
	}
	defer served.Close()
	info, err := served.Stat()
	if err != nil || !info.Mode().IsRegular() {
		http.NotFound(w, r)
		return
	}
	http.ServeContent(w, r, info.Name(), info.ModTime(), served)
}
