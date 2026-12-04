package aviationweather

import (
	"context"
	"net/http"
	"regexp"
	"strings"
	"sync"
	"time"

	"ijvefb/internal/kit/weather"
)

const (
	sigmetTTL        = 5 * time.Minute
	sigmetFailureTTL = 30 * time.Second
)

var airportCode = regexp.MustCompile(`^[A-Za-z0-9]{4}$`)

type sigmetCache struct {
	mu        sync.Mutex
	data      []byte
	nextFetch time.Time
}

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
				writeArray(w, http.StatusBadGateway, nil)
				return
			}
			writeArray(w, http.StatusOK, data)
		})
	}

	var cache sigmetCache
	mux.HandleFunc("GET /sigmets", func(w http.ResponseWriter, r *http.Request) {
		data := cache.get(r.Context(), client, now)
		if data == nil {
			writeArray(w, http.StatusServiceUnavailable, nil)
			return
		}
		writeArray(w, http.StatusOK, data)
	})
	return mux
}

func (cache *sigmetCache) get(ctx context.Context, client weather.Client, now func() time.Time) []byte {
	cache.mu.Lock()
	defer cache.mu.Unlock()
	if !now().Before(cache.nextFetch) {
		// A disconnected caller should not cancel the shared refresh; the HTTP client bounds it.
		data, err := client.InternationalSIGMETs(context.WithoutCancel(ctx))
		if err != nil {
			cache.nextFetch = now().Add(sigmetFailureTTL)
		} else {
			cache.data = data
			cache.nextFetch = now().Add(sigmetTTL)
		}
	}
	return cache.data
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
