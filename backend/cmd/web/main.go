// Command web is the IJV EFB web service: vAMSYS sign-in, the app shell and its API, and the static files.
package main

import (
	"context"
	"log"
	"net"
	"net/http"
	"net/url"
	"os"
	"os/signal"
	"regexp"
	"strconv"
	"strings"
	"syscall"
	"time"

	"ijvefb/internal/kit/acarslog"
	"ijvefb/internal/kit/hoppie"
	"ijvefb/internal/kit/ofprender"
	openaipkit "ijvefb/internal/kit/openaip"
	"ijvefb/internal/kit/ourairports"
	"ijvefb/internal/kit/vamsys"
	"ijvefb/internal/kit/weather"
	"ijvefb/internal/modules/acars"
	"ijvefb/internal/modules/airports"
	"ijvefb/internal/modules/auth"
	"ijvefb/internal/modules/aviationweather"
	"ijvefb/internal/modules/flightprogress"
	"ijvefb/internal/modules/ofp"
	"ijvefb/internal/modules/openaip"
	"ijvefb/internal/modules/shell"
)

var nonAlphanumeric = regexp.MustCompile(`[^A-Za-z0-9]`)

func main() {
	handler, sessions, err := app(os.Getenv)
	if err != nil {
		log.Fatal(err)
	}
	go func() {
		for ; ; time.Sleep(time.Hour) {
			if err := sessions.Collect(); err != nil {
				log.Printf("collect sessions: %v", err)
			}
		}
	}()
	server := http.Server{
		Addr:              ":8080",
		Handler:           handler,
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       30 * time.Second,
		WriteTimeout:      45 * time.Second, // a PDF render may take 30 s; a cold diversion lookup fetches two CSV catalogs
		IdleTimeout:       30 * time.Second,
	}
	serveErr := make(chan error, 1)
	go func() { serveErr <- server.ListenAndServe() }()

	stop := make(chan os.Signal, 1)
	signal.Notify(stop, os.Interrupt, syscall.SIGTERM)
	defer signal.Stop(stop)
	select {
	case err := <-serveErr:
		if err != http.ErrServerClosed {
			log.Fatal(err)
		}
	case <-stop:
		ctx, cancel := context.WithTimeout(context.Background(), 50*time.Second)
		defer cancel()
		if err := server.Shutdown(ctx); err != nil {
			log.Printf("shutdown web server: %v", err)
		}
	}
}

func app(getenv func(string) string) (http.Handler, *auth.Store, error) {
	env := func(key, fallback string) string {
		if value := getenv(key); value != "" {
			return value
		}
		return fallback
	}
	root := env("EFB_ROOT", "/srv/efb")
	sessions := &auth.Store{Dir: env("SESSION_DIR", "/var/lib/efb/sessions")}
	if err := os.MkdirAll(sessions.Dir, 0o700); err != nil {
		return nil, nil, err
	}

	upstream := client(15*time.Second, 15*time.Second)
	vamsysClient := vamsys.Client{HTTP: client(5*time.Second, 15*time.Second), BaseURL: vamsys.BaseURL}
	hoppieClient := hoppie.Client{HTTP: upstream, URL: hoppie.Endpoint, Station: env("HOPPIE_STATION", "IJVOPS"), Logon: getenv("HOPPIE_LOGON")}
	vatsimClient := hoppie.Client{HTTP: upstream, URL: hoppie.Endpoint, Station: env("HOPPIE_STATION", "IJVOPS"), Logon: getenv("HOPPIE_LOGON_VATSIM")}
	progress := flightprogress.Web{Vamsys: vamsysClient, ClientID: getenv("VAMSYS_OPS_CLIENT_ID"), Secret: getenv("VAMSYS_OPS_CLIENT_SECRET")}
	var staff acars.Staff
	if getenv("ACARS_STAFF_INBOX_ENABLED") == "1" {
		rankID, _ := strconv.ParseInt(strings.TrimSpace(getenv("VAMSYS_ACARS_STAFF_RANK_ID")), 10, 64)
		staff = acars.Staff{Vamsys: vamsysClient, ClientID: progress.ClientID, Secret: progress.Secret, RankID: rankID}
	}
	acarsWeb := acars.Web{Hoppie: hoppieClient, Vatsim: vatsimClient, Log: acarslog.JSONLog{Dir: acarslog.DefaultDir}, Staff: staff}
	tiles := openaip.Handler{Client: openaipkit.Client{
		HTTP:    client(6*time.Second, 6*time.Second),
		BaseURL: openaipkit.BaseURL,
		Key:     strings.TrimSpace(getenv("OPENAIP_API_KEY")),
	}}

	// The aviation data routes run in-process behind the ops query keys.
	aviation := http.NewServeMux()
	aviation.Handle("/", aviationweather.NewHandler(weather.Client{HTTP: upstream, BaseURL: weather.BaseURL}))
	airports.RegisterRoutes(aviation, ourairports.Client{HTTP: upstream, BaseURL: ourairports.BaseURL})

	authModule := &auth.Module{
		Sessions:    sessions,
		Vamsys:      vamsysClient,
		ClientID:    env("VAMSYS_CLIENT_ID", "867"),
		RedirectURI: env("VAMSYS_REDIRECT_URI", "https://efb.ijvirtual.org/index.php"),
		OpsClientID: progress.ClientID,
		OpsSecret:   progress.Secret,
		Root:        root,
	}
	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "text/plain; charset=utf-8")
		_, _ = w.Write([]byte("ok\n"))
	})
	authModule.Register(mux)
	ofP := ofp.Handler{Renderer: ofprender.Client{
		HTTP:  client(3*time.Second, 30*time.Second),
		URL:   getenv("OFP_RENDER_URL"),
		Token: getenv("OFP_RENDER_TOKEN"),
	}}
	ofP.Register(mux, authModule)
	(&shell.Module{
		Auth:            authModule,
		Root:            root,
		Hoppie:          hoppieClient.Logon != "" || vatsimClient.Logon != "",
		InboxConfigured: staff.Configured(),
		LiveProgress:    progress.Configured(),
		OpenAIP:         tiles.Client.Key != "",
		// The order the PHP endpoint checked its query keys in.
		Ops: []shell.Route{
			{Keys: []string{"logout"}, Method: http.MethodPost, Handler: auth.Logout},
			{Keys: []string{"openaip_tile"}, Handler: tiles.Tile},
			{Keys: []string{"sigmets"}, Handler: internal(aviation, func(url.Values) *url.URL { return &url.URL{Path: "/sigmets"} })},
			{Keys: []string{"vamsys_dispatch"}, Method: http.MethodGet, Handler: authModule.BookedDispatch},
			{Keys: []string{"vamsys_records"}, Method: http.MethodGet, Handler: authModule.PilotRecords},
			{Keys: []string{"profile"}, Handler: authModule.UpdateProfile},
			{Keys: []string{"taxi_overspeed"}, Method: http.MethodGet, Handler: authModule.TaxiOverspeed},
			{Keys: []string{"runways", "icao"}, Handler: internal(aviation, runwaysURL)},
			{Keys: []string{"flight_progress"}, Method: http.MethodGet, Handler: progress.Get},
			{Keys: []string{"acars_inbox"}, Handler: acarsWeb.Inbox},
			{Keys: []string{"hoppie"}, Handler: acarsWeb.Telex},
			{Keys: []string{"diversion_airports"}, Handler: internal(aviation, diversionURL)},
			{Keys: []string{"proxy_weather", "icao", "type"}, Handler: internal(aviation, weatherURL)},
		},
	}).Register(mux)
	return mux, sessions, nil
}

// internal serves an ops query key from the in-process aviation routes at the URL target builds.
func internal(aviation http.Handler, target func(url.Values) *url.URL) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		inner := r.Clone(r.Context())
		inner.Method = http.MethodGet
		inner.URL = target(r.URL.Query())
		aviation.ServeHTTP(w, inner)
	}
}

func diversionURL(query url.Values) *url.URL {
	params := url.Values{"lat": {query.Get("lat")}, "lon": {query.Get("lon")}}
	if query.Has("radius") {
		params.Set("radius", query.Get("radius"))
	}
	return &url.URL{Path: "/diversion", RawQuery: params.Encode()}
}

// weatherURL maps type airport, taf or anything else (METAR) to its route, with a cleaned ICAO code.
func weatherURL(query url.Values) *url.URL {
	kind := query.Get("type")
	if kind != "airport" && kind != "taf" {
		kind = "metar"
	}
	icao := strings.ToUpper(nonAlphanumeric.ReplaceAllString(query.Get("icao"), ""))
	return &url.URL{Path: "/" + kind, RawQuery: url.Values{"icao": {icao}}.Encode()}
}

func runwaysURL(query url.Values) *url.URL {
	icao := strings.ToUpper(nonAlphanumeric.ReplaceAllString(query.Get("icao"), ""))
	return &url.URL{Path: "/runways", RawQuery: url.Values{"icao": {icao}}.Encode()}
}

// client never follows redirects, like the PHP cURL and stream calls it replaces.
func client(connect, total time.Duration) *http.Client {
	transport := http.DefaultTransport.(*http.Transport).Clone()
	transport.DialContext = (&net.Dialer{Timeout: connect, KeepAlive: 30 * time.Second}).DialContext
	return &http.Client{
		Transport: transport,
		Timeout:   total,
		CheckRedirect: func(*http.Request, []*http.Request) error {
			return http.ErrUseLastResponse
		},
	}
}
