package aviationweather

import (
	"net/http"
	"regexp"
	"strings"
	"time"

	"ijvefb/internal/kit/cache"
	"ijvefb/internal/kit/weather"
)

const (
	sigmetTTL        = 5 * time.Minute
	sigmetFailureTTL = 30 * time.Second
)

var airportCode = regexp.MustCompile(`^[A-Za-z0-9]{4}$`)

func NewHandler(client weather.Client) http.Handler {
	return newHandler(client, time.Now)
}

func newHandler(client weather.Client, now func() time.Time) http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusOK)
	})
	for _, kind := range []string{"metar", "taf"} {
		mux.HandleFunc("GET /"+kind, func(w http.ResponseWriter, r *http.Request) {
			airport := r.URL.Query().Get("icao")
			if !airportCode.MatchString(airport) {
				writeArray(w, http.StatusOK, nil)
				return
			}
			data, err := client.JSONReport(r.Context(), kind, strings.ToUpper(airport))
			if err != nil {
				writeArray(w, http.StatusServiceUnavailable, nil)
				return
			}
			writeArray(w, http.StatusOK, data)
		})
	}

	sigmets := &cache.Cache[[]byte]{TTL: sigmetTTL, RetryTTL: sigmetFailureTTL}
	mux.HandleFunc("GET /sigmets", func(w http.ResponseWriter, r *http.Request) {
		data := sigmets.Get(r.Context(), now, client.InternationalSIGMETs)
		if data == nil {
			writeArray(w, http.StatusServiceUnavailable, nil)
			return
		}
		writeArray(w, http.StatusOK, *data)
	})
	return mux
}

func writeArray(w http.ResponseWriter, status int, data []byte) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	if data == nil {
		_, _ = w.Write([]byte("[]"))
		return
	}
	_, _ = w.Write(data)
}
