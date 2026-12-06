package airports

import (
	"encoding/json"
	"net/http"
	"strings"
	"time"

	"ijvefb/internal/kit/ourairports"
)

func RegisterRoutes(mux *http.ServeMux, client ourairports.Client) {
	catalog := newCatalog(client, time.Now)
	mux.HandleFunc("GET /airport", catalog.lookup)
	mux.HandleFunc("GET /diversion", catalog.diversion)
	mux.HandleFunc("GET /runways", catalog.runwaysByAirport)
}

func (catalog *catalog) lookup(w http.ResponseWriter, r *http.Request) {
	code := strings.ToUpper(r.URL.Query().Get("icao"))
	if !lookupCode.MatchString(code) {
		writeJSON(w, http.StatusOK, []coordinates{})
		return
	}
	data := catalog.airports.Get(r.Context(), catalog.now, catalog.loadAirports)
	if data == nil {
		writeJSON(w, http.StatusServiceUnavailable, []coordinates{})
		return
	}
	if entry, ok := data.points[code]; ok {
		writeJSON(w, http.StatusOK, []coordinates{entry.point})
		return
	}
	writeJSON(w, http.StatusOK, []coordinates{})
}

func (catalog *catalog) diversion(w http.ResponseWriter, r *http.Request) {
	query := r.URL.Query()
	lat, latOK := numberInRange(query.Get("lat"), -90, 90)
	lon, lonOK := numberInRange(query.Get("lon"), -180, 180)
	radius, radiusOK := 300.0, true
	if query.Has("radius") {
		radius, radiusOK = numberInRange(query.Get("radius"), 1, 600)
	}
	if !latOK || !lonOK || !radiusOK {
		writeJSON(w, http.StatusBadRequest, errorResponse{Error: "Invalid position or radius."})
		return
	}
	airports := catalog.airports.Get(r.Context(), catalog.now, catalog.loadAirports)
	if airports == nil {
		writeJSON(w, http.StatusServiceUnavailable, errorResponse{Error: catalogUnavailable})
		return
	}
	runways := catalog.runways.Get(r.Context(), catalog.now, catalog.loadRunways)
	if runways == nil {
		writeJSON(w, http.StatusServiceUnavailable, errorResponse{Error: catalogUnavailable})
		return
	}
	writeJSON(w, http.StatusOK, nearest(airports.candidates, *runways, lat, lon, radius))
}

const catalogUnavailable = "The airport catalogue is temporarily unavailable."

type errorResponse struct {
	Error string `json:"error"`
}

func writeJSON(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(value)
}
