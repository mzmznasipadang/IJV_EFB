package taxioverspeed

import (
	"testing"
	"time"
)

var t0 = time.Date(2026, 3, 10, 12, 0, 0, 0, time.UTC)

// track builds positions 1 s apart from (altitude, speed) pairs.
func track(points ...[2]int) []Position {
	out := make([]Position, len(points))
	for i, p := range points {
		out[i] = Position{Time: t0.Add(time.Duration(i) * time.Second), Alt: p[0], GS: p[1]}
	}
	return out
}

// run repeats one reading n times.
func run(n, alt, gs int) [][2]int {
	out := make([][2]int, n)
	for i := range out {
		out[i] = [2]int{alt, gs}
	}
	return out
}

func cat(parts ...[][2]int) (all [][2]int) {
	for _, p := range parts {
		all = append(all, p...)
	}
	return
}

func TestDetect(t *testing.T) {
	slow := run(3, 100, 10)
	ramp := func(from, to, step int) (out [][2]int) {
		for v := from; v <= to; v += step {
			out = append(out, [2]int{100, v})
		}
		return
	}
	landing := cat(slow, run(3, 100, 40), run(3, 3000, 200), run(15, 100, 80))
	tests := []struct {
		name   string
		step   time.Duration
		points [][2]int
		events int
	}{
		{"3.0s above limit is not an event", time.Second, cat(slow, run(3, 100, 35), slow), 0},
		{"4.0s above limit is an event", time.Second, cat(slow, run(4, 100, 35), slow), 1},
		{"3.5s above limit is an event", 500 * time.Millisecond, cat(slow, run(7, 100, 35), slow), 1},
		{"exactly 30 kt not counted", time.Second, cat(slow, run(20, 100, 30), slow), 0},
		{"two samples 4s apart count", 4 * time.Second, cat(slow, run(2, 100, 35), slow), 1},
		{"single sample followed 5s later by 20 kt counts", 5 * time.Second, cat(slow, run(1, 100, 38), run(1, 100, 20), slow), 1},
		{"normal takeoff roll excluded", time.Second, cat(slow, ramp(31, 90, 3), run(3, 1500, 150)), 0},
		{"normal landing rollout excluded", time.Second, cat(landing, run(3, 100, 10)), 0},
		{"taxi-in at 40 kt 90s after touchdown counts", time.Second, cat(landing, run(75, 100, 40), run(30, 100, 40), run(3, 100, 10)), 1},
		{"taxi-out then straight into takeoff counts once", time.Second, cat(slow, run(20, 100, 40), ramp(45, 90, 5), run(3, 1500, 150)), 1},
		{"bogus first altitude at elevated field", time.Second, cat(run(1, 0, 0), run(4, 1000, 10), run(10, 1000, 38), run(3, 1000, 10)), 1},
		{"two events in one flight", time.Second, cat(slow, run(8, 100, 35), slow, run(8, 100, 35), slow), 2},
		{"sparse track lifts off straight from a slow sample", 20 * time.Second, cat(slow, run(3, 1500, 150), run(3, 100, 10)), 0},
	}
	for _, tc := range tests {
		positions := track(tc.points...)
		for i := range positions {
			positions[i].Time = t0.Add(time.Duration(i) * tc.step)
		}
		if got := len(Detect(positions)); got != tc.events {
			t.Errorf("%s: got %d events, want %d", tc.name, got, tc.events)
		}
	}
}

func ev() []Event { return []Event{{Start: t0, Duration: 8 * time.Second, MaxKt: 38}} }

func pirep(id int64, day int, events []Event) Pirep {
	return Pirep{ID: id, Flight: "IJV1", Departure: time.Date(2026, 3, day, 8, 0, 0, 0, time.UTC), Events: events}
}

func banned(t *testing.T) *Ledger {
	l := &Ledger{}
	l.Apply(pirep(1, 1, ev()))
	l.Apply(pirep(2, 2, ev()))
	l.Apply(pirep(3, 3, ev()))
	if !l.Banned() || l.Active() != 3 {
		t.Fatalf("third strike must ban: banned=%v active=%d", l.Banned(), l.Active())
	}
	return l
}

func TestThirdStrikeBansAndOnePerPirep(t *testing.T) {
	l := &Ledger{}
	l.Apply(pirep(1, 1, append(ev(), ev()...)))
	if l.Active() != 1 {
		t.Fatalf("two events in one PIREP must be one strike, got %d", l.Active())
	}
	banned(t)
}

func TestCleanPirepAfterBanLifts(t *testing.T) {
	l := banned(t)
	l.Apply(pirep(4, 5, nil))
	if l.Banned() || l.Active() != 0 || l.RetrainingPirep == nil || *l.RetrainingPirep != 4 {
		t.Fatalf("retraining must lift ban: %+v", l)
	}
}

func TestOverspeedAfterBanKeepsBan(t *testing.T) {
	l := banned(t)
	l.Apply(pirep(4, 5, ev()))
	if !l.Banned() || l.Active() != 3 {
		t.Fatalf("ban must stay with 3 strikes: banned=%v active=%d", l.Banned(), l.Active())
	}
}

func TestUnverifiedPirepNeitherStrikesNorRetrains(t *testing.T) {
	l := &Ledger{}
	l.Apply(Pirep{ID: 1, Flight: "IJV1", Departure: t0, Unverified: true})
	if !l.Seen(1) || l.Active() != 0 {
		t.Fatalf("unverified PIREP must be processed without a strike: %+v", l)
	}
	b := banned(t)
	b.Apply(Pirep{ID: 9, Flight: "IJV1", Departure: time.Date(2026, 3, 20, 8, 0, 0, 0, time.UTC), Unverified: true})
	if !b.Banned() || b.RetrainingPirep != nil {
		t.Fatalf("unverified PIREP must not lift the ban: %+v", b)
	}
}

func TestMonthlyExpiry(t *testing.T) {
	l := &Ledger{}
	l.Apply(pirep(1, 1, ev()))
	l.Apply(pirep(2, 2, ev()))
	l.Expire(time.Date(2026, 4, 1, 0, 0, 0, 0, time.UTC))
	if l.Active() != 1 || l.Strikes[0].ExpiredOn == nil || *l.Strikes[0].ExpiredOn != "2026-04-01" {
		t.Fatalf("oldest strike must expire first on the 1st: %+v", l.Strikes)
	}
	l.Expire(time.Date(2026, 4, 30, 0, 0, 0, 0, time.UTC))
	if l.Active() != 1 {
		t.Fatalf("only one expiry per month, active=%d", l.Active())
	}
	l.Expire(time.Date(2026, 5, 1, 0, 0, 0, 0, time.UTC))
	if l.Active() != 0 {
		t.Fatalf("second month must expire the second strike, active=%d", l.Active())
	}
}

func TestNoExpiryWhileBanned(t *testing.T) {
	l := banned(t)
	l.Expire(time.Date(2026, 6, 1, 0, 0, 0, 0, time.UTC))
	if l.Active() != 3 || !l.Banned() {
		t.Fatalf("banned pilot must not expire strikes: active=%d", l.Active())
	}
}

func TestReprocessingIsNoOp(t *testing.T) {
	l := &Ledger{}
	l.Apply(pirep(1, 1, ev()))
	l.Apply(pirep(1, 1, ev()))
	if l.Active() != 1 || len(l.Processed) != 1 {
		t.Fatalf("same PIREP must count once: active=%d processed=%v", l.Active(), l.Processed)
	}
}
