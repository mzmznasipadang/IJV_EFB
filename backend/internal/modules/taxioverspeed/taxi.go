// Package taxioverspeed detects taxi overspeed events in a PIREP track and keeps the strike/ban ledger.
package taxioverspeed

import "time"

const (
	LimitKt    = 30
	MinSeconds = 6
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

// Detect returns taxi overspeed events: groundspeed above LimitKt continuously for more than MinSeconds.
// Takeoff rolls (run ends airborne or reaches takeoffKt) and the landing rollout (until speed first
// drops to LimitKt) are excluded. Positions must be oldest first.
func Detect(positions []Position) []Event {
	if len(positions) == 0 {
		return nil
	}
	dep, arr := positions[0].Alt, positions[len(positions)-1].Alt
	airborne, rollout, peak := false, false, dep
	var events []Event
	var run []Position
	flush := func(excluded bool) {
		if len(run) > 1 && !excluded {
			event := Event{Start: run[0].Time, Duration: run[len(run)-1].Time.Sub(run[0].Time)}
			for _, p := range run {
				event.MaxKt = max(event.MaxKt, p.GS)
			}
			if event.Duration > MinSeconds*time.Second && event.MaxKt < takeoffKt {
				events = append(events, event)
			}
		}
		run = nil
	}
	for _, p := range positions {
		peak = max(peak, p.Alt)
		if !airborne && p.Alt > dep+airborneFt {
			flush(true)
			airborne = true
			continue
		}
		if airborne {
			if p.Alt > arr+airborneFt || peak < arr+climbedFt {
				continue
			}
			airborne, rollout = false, true
		}
		if rollout {
			if p.GS > LimitKt {
				continue
			}
			rollout = false
		}
		if p.GS > LimitKt {
			run = append(run, p)
		} else {
			flush(false)
		}
	}
	flush(false)
	return events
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
