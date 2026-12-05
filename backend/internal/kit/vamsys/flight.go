package vamsys

import (
	"context"
	"encoding/json"
	"math"
	"strconv"
	"strings"
	"time"
)

// FlightProgress is the dashboard subset of live flight-map data.
type FlightProgress struct {
	Phase   string `json:"phase"`
	Percent *int   `json:"percent"`
	ETA     int64  `json:"eta,omitempty"`
}

type Dispatch struct {
	Code, Number, From, To string
}

// LiveProgress returns nil when there is no unambiguous live match for this pilot and dispatch.
func (client Client) LiveProgress(ctx context.Context, token string, pilotID int64, username string, dispatch Dispatch) (*FlightProgress, error) {
	const base = "/api/v3/operations"
	reply, err := client.get(ctx, token, base+"/flight-map")
	if err != nil {
		return nil, err
	}
	var flights []struct {
		BookingID                        int64
		Pilot                            struct{ Username string }
		Booking                          struct{ Callsign, FlightNumber string }
		DepartureAirport, ArrivalAirport struct{ ICAO string }
		Progress                         struct {
			CurrentPhase, ETA, EstimatedArrivalTime string
			RouteDistance, DistanceRemaining        *float64
		}
	}
	if json.Unmarshal(reply["data"], &flights) != nil || flights == nil {
		return nil, ErrRejected
	}
	match := -1
	for i := range flights {
		flight := &flights[i]
		if flight.BookingID <= 0 || !strings.EqualFold(flight.Pilot.Username, username) ||
			!strings.EqualFold(flight.DepartureAirport.ICAO, dispatch.From) || !strings.EqualFold(flight.ArrivalAirport.ICAO, dispatch.To) ||
			!(strings.EqualFold(flight.Booking.Callsign, dispatch.Code) || strings.EqualFold(flight.Booking.FlightNumber, dispatch.Code) ||
				strings.EqualFold(flight.Booking.FlightNumber, dispatch.Number)) {
			continue
		}
		if match >= 0 {
			return nil, nil
		}
		match = i
	}
	if match < 0 {
		return nil, nil
	}
	flight := &flights[match]
	// The map gives a username, not a pilot ID. Confirm booking ownership before sharing telemetry.
	booking, err := client.data(ctx, token, base+"/bookings/"+strconv.FormatInt(flight.BookingID, 10))
	if err != nil {
		return nil, err
	}
	var owner, id int64
	if json.Unmarshal(booking["id"], &id) != nil || id != flight.BookingID ||
		json.Unmarshal(booking["pilot_id"], &owner) != nil || owner != pilotID || string(booking["deleted_at"]) != "null" {
		return nil, nil
	}
	progress := flight.Progress
	live := FlightProgress{Phase: strings.TrimSpace(progress.CurrentPhase)}
	if total, remaining := progress.RouteDistance, progress.DistanceRemaining; total != nil && *total > 0 && remaining != nil && *remaining >= 0 {
		percent := int(math.Round(100 * (1 - min(*remaining / *total, 1))))
		live.Percent = &percent
	}
	for _, value := range [...]string{progress.ETA, progress.EstimatedArrivalTime} {
		if eta, err := time.Parse(time.RFC3339, value); err == nil && eta.Unix() > 0 {
			live.ETA = eta.Unix()
			break
		}
	}
	if live.Phase == "" && live.Percent == nil && live.ETA == 0 {
		return nil, nil
	}
	return &live, nil
}
