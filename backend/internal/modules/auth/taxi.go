package auth

import (
	"context"
	"encoding/json"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"sync"
	"time"

	"ijvefb/internal/kit/vamsys"
	"ijvefb/internal/modules/taxioverspeed"
)

// taxiMu serializes the read-modify-write of ledger files within this process.
var taxiMu sync.Mutex

func taxiPath(pilotID int64) string {
	dir := os.Getenv("TAXI_DIR")
	if dir == "" {
		dir = "/var/lib/efb/taxi"
	}
	return filepath.Join(dir, strconv.FormatInt(pilotID, 10)+".json")
}

func loadTaxi(path string) (ledger taxioverspeed.Ledger, err error) {
	raw, err := os.ReadFile(path)
	if os.IsNotExist(err) {
		return ledger, nil
	}
	if err == nil {
		err = json.Unmarshal(raw, &ledger)
	}
	return ledger, err
}

// saveTaxi replaces the file by rename so a crash never leaves a partial ledger.
func saveTaxi(path string, ledger taxioverspeed.Ledger) error {
	raw, err := json.Marshal(ledger)
	if err != nil {
		return err
	}
	if err = os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
		return err
	}
	file, err := os.CreateTemp(filepath.Dir(path), ".tmp-")
	if err != nil {
		return err
	}
	_, err = file.Write(raw)
	if closeErr := file.Close(); err == nil {
		err = closeErr
	}
	if err == nil {
		err = os.Rename(file.Name(), path)
	}
	if err != nil {
		_ = os.Remove(file.Name())
	}
	return err
}

// TaxiOverspeed serves the signed-in pilot's taxi overspeed strikes, first processing new PIREPs.
func (module *Module) TaxiOverspeed(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	ctx, cancel := context.WithTimeout(r.Context(), 25*time.Second)
	defer cancel()
	pilot := FromContext(ctx)
	token, err := module.bookingToken(ctx, r, pilot)
	if err != nil {
		bookingError(w, err)
		return
	}
	pireps, err := module.Vamsys.PilotPirepsPage(ctx, token)
	if err != nil {
		bookingError(w, err)
		return
	}

	taxiMu.Lock()
	defer taxiMu.Unlock()
	path := taxiPath(pilot.VamsysPilotID)
	ledger, err := loadTaxi(path)
	if err != nil {
		http.Error(w, "taxi ledger unreadable", http.StatusInternalServerError)
		return
	}
	// shortcut: a rules change rebuilds from the 25 most recent PIREPs, older strikes are dropped; keep history if rules change often
	rebuilt := ledger.Rules < taxioverspeed.RulesVersion
	if rebuilt {
		ledger = taxioverspeed.Ledger{Rules: taxioverspeed.RulesVersion}
	}
	var fresh []vamsys.PirepSummary
	for _, p := range pireps {
		if !ledger.Seen(p.ID) {
			if _, err := time.Parse(time.RFC3339, p.DepartureTime); err == nil {
				fresh = append(fresh, p)
			}
		}
	}
	slices.Reverse(fresh) // oldest first
	processed := make([]taxioverspeed.Pirep, len(fresh))
	errs := make([]error, len(fresh))
	var wg sync.WaitGroup
	sem := make(chan struct{}, 4)
	for i, p := range fresh {
		wg.Add(1)
		go func() {
			defer wg.Done()
			sem <- struct{}{}
			defer func() { <-sem }()
			positions, err := module.Vamsys.PirepPositions(ctx, token, p.ID)
			if err != nil {
				errs[i] = err
				return
			}
			var track []taxioverspeed.Position
			for _, q := range positions {
				if t, err := time.Parse(time.RFC3339, q.CreatedAt); err == nil {
					track = append(track, taxioverspeed.Position{Time: t, Alt: q.Altitude, GS: q.Groundspeed})
				}
			}
			departure, _ := time.Parse(time.RFC3339, p.DepartureTime)
			flight := p.Callsign
			if flight == "" {
				flight = p.FlightNumber
			}
			processed[i] = taxioverspeed.Pirep{ID: p.ID, Flight: flight, Departure: departure, Events: taxioverspeed.Detect(track), Unverified: len(track) == 0}
		}()
	}
	wg.Wait()
	for _, err := range errs {
		if err != nil {
			bookingError(w, err)
			return
		}
	}
	for _, p := range processed {
		ledger.Apply(p)
	}
	ledger.Expire(time.Now())
	if len(processed) > 0 || rebuilt {
		ledger.Rules = taxioverspeed.RulesVersion
		if err := saveTaxi(path, ledger); err != nil {
			http.Error(w, "taxi ledger unwritable", http.StatusInternalServerError)
			return
		}
	}

	type strike struct {
		taxioverspeed.Strike
		Active bool `json:"active"`
	}
	strikes := make([]strike, len(ledger.Strikes))
	for i, s := range ledger.Strikes {
		strikes[i] = strike{s, s.ExpiredOn == nil}
	}
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]any{
		"limit_kt": taxioverspeed.LimitKt, "min_seconds": taxioverspeed.MinSeconds, "max_strikes": taxioverspeed.MaxStrikes,
		"active_strikes": ledger.Active(), "banned": ledger.Banned(), "banned_since": ledger.BannedSince,
		"retraining_pirep_id": ledger.RetrainingPirep, "strikes": strikes, "checked_through": ledger.CheckedThrough,
	})
}
