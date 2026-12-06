package vamsys

import (
	"context"
	"encoding/json"
	"strconv"
)

const pilotBookings = "/api/v3/pilot/bookings"

type Booking struct {
	ID           int64  `json:"id"`
	PilotID      int64  `json:"pilot_id"`
	DepartureID  int64  `json:"departure_id"`
	ArrivalID    int64  `json:"arrival_id"`
	Callsign     string `json:"callsign"`
	FlightNumber string `json:"flight_number"`
	Route        string `json:"user_route"`
	Departure    string `json:"departure_time"`
	Arrival      string `json:"arrival_time"`
	ETA          string `json:"estimated_arrival_time"`
	Passengers   *int   `json:"passengers"`
}

func (client Client) CurrentBooking(ctx context.Context, token string, pilotID int64) (*Booking, error) {
	reply, err := client.get(ctx, token, pilotBookings+"?filter%5Bstatus%5D=current&page%5Bsize%5D=1&sort=-id")
	if err != nil {
		return nil, err
	}
	var bookings []Booking
	if json.Unmarshal(reply["data"], &bookings) != nil || bookings == nil {
		return nil, ErrRejected
	}
	if len(bookings) == 0 {
		return nil, nil
	}
	if booking := &bookings[0]; booking.ID > 0 && booking.PilotID == pilotID {
		return booking, nil
	}
	return nil, ErrRejected
}

func (client Client) BookingOFP(ctx context.Context, token string, id int64) (json.RawMessage, error) {
	data, err := client.data(ctx, token, pilotBookings+"/"+strconv.FormatInt(id, 10)+"/simbrief")
	if err != nil {
		return nil, err
	}
	ofp := data["ofp_data"]
	if len(ofp) == 0 || ofp[0] != '{' {
		return nil, ErrRejected
	}
	return ofp, nil
}

type Airport struct {
	ICAO string `json:"icao_code"`
	IATA string `json:"iata_code"`
	Name string `json:"name"`
}

func (client Client) BookingAirport(ctx context.Context, token string, id int64) (Airport, error) {
	data, err := client.data(ctx, token, "/api/v3/operations/airports/"+strconv.FormatInt(id, 10))
	if err != nil {
		return Airport{}, err
	}
	var airport Airport
	_ = json.Unmarshal(data["icao"], &airport.ICAO)
	_ = json.Unmarshal(data["iata"], &airport.IATA)
	_ = json.Unmarshal(data["name"], &airport.Name)
	if airport.ICAO == "" {
		return Airport{}, ErrRejected
	}
	return airport, nil
}

// PilotStatistics returns the pilot's statistics "data" object unchanged.
func (client Client) PilotStatistics(ctx context.Context, token string) (json.RawMessage, error) {
	reply, err := client.get(ctx, token, "/api/v3/pilot/statistics")
	if err != nil {
		return nil, err
	}
	if data := reply["data"]; len(data) > 0 && data[0] == '{' {
		return data, nil
	}
	return nil, ErrRejected
}

// PilotPireps returns the latest PIREPs and the airport IDs they use.
func (client Client) PilotPireps(ctx context.Context, token string) (json.RawMessage, []int64, error) {
	data, items, err := client.list(ctx, token, "/api/v3/pilot/pireps?page%5Bsize%5D=25&sort=-departure_time")
	if err != nil {
		return nil, nil, err
	}
	var ids []int64
	for _, item := range items {
		var pirep struct {
			Departure int64 `json:"departure_id"`
			Arrival   int64 `json:"arrival_id"`
		}
		_ = json.Unmarshal(item, &pirep)
		ids = append(ids, pirep.Departure, pirep.Arrival)
	}
	return data, ids, nil
}

// PilotRosters returns the latest personal rosters and the airport IDs their legs use.
func (client Client) PilotRosters(ctx context.Context, token string) (json.RawMessage, []int64, error) {
	data, items, err := client.list(ctx, token, "/api/v3/pilot/rosters/personal?page%5Bsize%5D=10")
	if err != nil {
		return nil, nil, err
	}
	var ids []int64
	for _, item := range items {
		var roster struct {
			Details []struct {
				Departure struct {
					AirportID int64 `json:"airport_id"`
				} `json:"departure"`
				Arrival struct {
					AirportID int64 `json:"airport_id"`
				} `json:"arrival"`
			} `json:"details"`
		}
		_ = json.Unmarshal(item, &roster)
		for _, leg := range roster.Details {
			ids = append(ids, leg.Departure.AirportID, leg.Arrival.AirportID)
		}
	}
	return data, ids, nil
}

func (client Client) list(ctx context.Context, token, path string) (json.RawMessage, []json.RawMessage, error) {
	reply, err := client.get(ctx, token, path)
	if err != nil {
		return nil, nil, err
	}
	var items []json.RawMessage
	if json.Unmarshal(reply["data"], &items) != nil || items == nil {
		return nil, nil, ErrRejected
	}
	return reply["data"], items, nil
}
