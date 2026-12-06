package auth

import (
	"context"
	"encoding/json"
	"net/http"
	"strconv"
	"sync"
	"time"

	"ijvefb/internal/kit/vamsys"
)

// PilotRecords serves the signed-in pilot's own roster, statistics or logbook from vAMSYS.
func (module *Module) PilotRecords(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	kind := r.URL.Query().Get("vamsys_records")
	if kind != "roster" && kind != "statistics" && kind != "logbook" {
		w.WriteHeader(http.StatusBadRequest)
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 18*time.Second)
	defer cancel()
	token, err := module.bookingToken(ctx, r, FromContext(ctx))
	if err != nil {
		bookingError(w, err)
		return
	}
	var data json.RawMessage
	var ids []int64
	switch kind {
	case "statistics":
		data, err = module.Vamsys.PilotStatistics(ctx, token)
	case "logbook":
		data, ids, err = module.Vamsys.PilotPireps(ctx, token)
	default:
		data, ids, err = module.Vamsys.PilotRosters(ctx, token)
	}
	if err != nil {
		bookingError(w, err)
		return
	}
	reply := struct {
		Data     json.RawMessage           `json:"data"`
		Airports map[string]vamsys.Airport `json:"airports,omitempty"`
	}{Data: data}
	if kind != "statistics" {
		reply.Airports = module.airportsByID(ctx, ids)
	}
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(reply)
}

// airportsByID resolves airports best-effort; failures are simply left out.
func (module *Module) airportsByID(ctx context.Context, ids []int64) map[string]vamsys.Airport {
	found := map[string]vamsys.Airport{}
	var missing []int64
	module.airportsMu.Lock()
	seen := map[int64]bool{}
	for _, id := range ids {
		if id <= 0 || seen[id] {
			continue
		}
		seen[id] = true
		if airport, ok := module.airports[id]; ok {
			found[strconv.FormatInt(id, 10)] = airport
		} else {
			missing = append(missing, id)
		}
	}
	module.airportsMu.Unlock()
	if len(missing) == 0 || module.OpsClientID == "" || module.OpsSecret == "" {
		return found
	}
	ops, err := module.Vamsys.OperationsToken(ctx, module.OpsClientID, module.OpsSecret)
	if err != nil {
		return found
	}
	var wg sync.WaitGroup
	var mu sync.Mutex
	limit := make(chan struct{}, 8)
	for _, id := range missing {
		wg.Add(1)
		limit <- struct{}{}
		go func() {
			defer wg.Done()
			defer func() { <-limit }()
			airport, err := module.Vamsys.BookingAirport(ctx, ops, id)
			if err != nil {
				return
			}
			mu.Lock()
			found[strconv.FormatInt(id, 10)] = airport
			mu.Unlock()
			module.airportsMu.Lock()
			if module.airports == nil {
				module.airports = map[int64]vamsys.Airport{}
			}
			module.airports[id] = airport
			module.airportsMu.Unlock()
		}()
	}
	wg.Wait()
	return found
}
