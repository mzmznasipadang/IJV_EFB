// Package taxioverspeed detects taxi overspeed events in a PIREP track and keeps the strike/ban ledger.
package taxioverspeed

import (
	"slices"
	"time"
)

const (
	LimitKt    = 30
	MinSeconds = 3
	// RulesVersion changes whenever detection rules change; older ledgers are rebuilt.
	RulesVersion = 2
	// The landing rollout exclusion ends this long after touchdown at the latest.
	rolloutMax = 60 * time.Second
	MaxStrikes = 3

	// vAMSYS documents no numeric position phase codes, so ground vs airborne is inferred from altitude:
	// airborne once above departure elevation (first report) + airborneFt, landed once back within
	// airborneFt of arrival elevation (last report) after climbing at least climbedFt above it.
	airborneFt = 200
	climbedFt  = 1000
	// A ground run reaching this speed is a takeoff or rejected takeoff, not taxiing.
	takeoffKt = 60
)

type Position struct {
	Time time.Time
	Alt  int // ft
	GS   int // kt
}

type Event struct {
	Start    time.Time
	Duration time.Duration
	MaxKt    int
}

// Detect returns taxi overspeed events: groundspeed above LimitKt, from the first sample above the limit
// to the first following sample at or below it (or the run's last sample), for more than MinSeconds.
// A takeoff roll at the end of a run that ends airborne is trimmed off; a run reaching takeoffKt otherwise
// (rejected takeoff) is excluded. The landing rollout ends at the first sample <= LimitKt or rolloutMax
// after touchdown. Positions must be oldest first.
func Detect(positions []Position) []Event {
	if len(positions) == 0 {
		return nil
	}
	dep, arr := medianAlt(positions[:min(5, len(positions))]), medianAlt(positions[max(0, len(positions)-5):])
	airborne, rollout, peak := false, false, dep
	var touchdown time.Time
	var events []Event
	var run []Position
	flush := func(end time.Time, takeoff bool) {
		r := run
		run = nil
		if len(r) == 0 {
			return
		}
		if takeoff {
			// Walk back to the start of the final acceleration, then past its flat low-speed start.
			i := len(r) - 1
			for i > 0 && r[i-1].GS <= r[i].GS {
				i--
			}
			for i < len(r)-1 && r[i+1].GS == r[i].GS {
				i++
			}
			end, r = r[i].Time, r[:i]
		}
		if len(r) == 0 {
			return
		}
		if end.IsZero() {
			end = r[len(r)-1].Time
		}
		event := Event{Start: r[0].Time, Duration: end.Sub(r[0].Time)}
		for _, p := range r {
			event.MaxKt = max(event.MaxKt, p.GS)
		}
		if event.Duration > MinSeconds*time.Second && event.MaxKt < takeoffKt {
			events = append(events, event)
		}
	}
	for _, p := range positions {
		peak = max(peak, p.Alt)
		if !airborne && p.Alt > dep+airborneFt {
			flush(time.Time{}, true)
			airborne = true
			continue
		}
		if airborne {
			if p.Alt > arr+airborneFt || peak < arr+climbedFt {
				continue
			}
			airborne, rollout, touchdown = false, true, p.Time
		}
		if rollout {
			if p.GS > LimitKt && p.Time.Sub(touchdown) < rolloutMax {
				continue
			}
			rollout = false
		}
		if p.GS > LimitKt {
			run = append(run, p)
		} else {
			flush(p.Time, false)
		}
	}
	flush(time.Time{}, false)
	return events
}

func medianAlt(ps []Position) int {
	alts := make([]int, len(ps))
	for i, p := range ps {
		alts[i] = p.Alt
	}
	slices.Sort(alts)
	return alts[len(alts)/2]
}

type Strike struct {
	PirepID   int64     `json:"pirep_id"`
	Flight    string    `json:"flight"`
	Date      time.Time `json:"date"`
	MaxKt     int       `json:"max_speed_kt"`
	DurationS int       `json:"duration_s"`
	ExpiredOn *string   `json:"expired_on"` // YYYY-MM-DD; nil while active
}

type Ledger struct {
	Processed       []int64    `json:"processed"`
	Strikes         []Strike   `json:"strikes"`
	BannedSince     *time.Time `json:"banned_since"`
	RetrainingPirep *int64     `json:"retraining_pirep_id"`
	ExpiryMonth     int        `json:"expiry_month"` // year*12+month-1 of the last monthly expiry applied
	CheckedThrough  *time.Time `json:"checked_through"`
	Rules           int        `json:"rules"` // RulesVersion the ledger was built with
}

type Pirep struct {
	ID         int64
	Flight     string
	Departure  time.Time
	Events     []Event
	Unverified bool // no position data (manual PIREP): processed, never a strike or retraining flight
}

func (l *Ledger) Banned() bool { return l.BannedSince != nil }

func (l *Ledger) Active() (n int) {
	for _, s := range l.Strikes {
		if s.ExpiredOn == nil {
			n++
		}
	}
	return
}

func (l *Ledger) Seen(id int64) bool {
	for _, p := range l.Processed {
		if p == id {
			return true
		}
	}
	return false
}

func monthIndex(t time.Time) int { t = t.UTC(); return t.Year()*12 + int(t.Month()) - 1 }

// Expire retires one active strike (oldest first, dated before that 1st) per 1st of the month UTC
// passed up to now. Months passing while banned expire nothing.
func (l *Ledger) Expire(now time.Time) {
	current := monthIndex(now)
	if l.ExpiryMonth == 0 {
		if len(l.Strikes) == 0 {
			return
		}
		l.ExpiryMonth = monthIndex(l.Strikes[0].Date)
	}
	for ; l.ExpiryMonth < current; l.ExpiryMonth++ {
		if l.Banned() {
			continue
		}
		first := time.Date((l.ExpiryMonth+1)/12, time.Month((l.ExpiryMonth+1)%12+1), 1, 0, 0, 0, 0, time.UTC)
		for i := range l.Strikes {
			if s := &l.Strikes[i]; s.ExpiredOn == nil && s.Date.Before(first) {
				day := first.Format("2006-01-02")
				s.ExpiredOn = &day
				break
			}
		}
	}
	if l.Banned() {
		l.ExpiryMonth = current
	}
}

// Apply records one PIREP; feed them oldest first. A PIREP already processed is ignored.
func (l *Ledger) Apply(p Pirep) {
	if l.Seen(p.ID) {
		return
	}
	l.Expire(p.Departure)
	l.Processed = append(l.Processed, p.ID)
	if p.Departure.After(derefTime(l.CheckedThrough)) {
		l.CheckedThrough = &p.Departure
	}
	if p.Unverified {
		return
	}
	switch {
	case l.Banned():
		if p.Departure.After(*l.BannedSince) && len(p.Events) == 0 {
			day := p.Departure.UTC().Format("2006-01-02")
			for i := range l.Strikes {
				if l.Strikes[i].ExpiredOn == nil {
					l.Strikes[i].ExpiredOn = &day
				}
			}
			id := p.ID
			l.BannedSince, l.RetrainingPirep = nil, &id
			l.ExpiryMonth = monthIndex(p.Departure)
		}
	case len(p.Events) > 0:
		strike := Strike{PirepID: p.ID, Flight: p.Flight, Date: p.Departure}
		for _, e := range p.Events {
			strike.MaxKt = max(strike.MaxKt, e.MaxKt)
			strike.DurationS += int(e.Duration.Seconds())
		}
		l.Strikes = append(l.Strikes, strike)
		if l.Active() >= MaxStrikes {
			since := p.Departure
			l.BannedSince, l.RetrainingPirep = &since, nil
		}
	}
}

func derefTime(t *time.Time) time.Time {
	if t == nil {
		return time.Time{}
	}
	return *t
}
