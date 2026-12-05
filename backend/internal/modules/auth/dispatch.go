package auth

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"time"

	"ijvefb/internal/kit/vamsys"
)

func (module *Module) BookedDispatch(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	ctx, cancel := context.WithTimeout(r.Context(), 18*time.Second)
	defer cancel()
	pilot := FromContext(ctx)
	token, err := module.bookingToken(ctx, r, pilot)
	if err != nil {
		bookingError(w, err)
		return
	}
	booking, err := module.Vamsys.CurrentBooking(ctx, token, pilot.VamsysPilotID)
	if err != nil {
		bookingError(w, err)
		return
	}
	if booking == nil {
		w.WriteHeader(http.StatusNotFound)
		return
	}
	reply := struct {
		Booking     *vamsys.Booking `json:"booking"`
		OFP         json.RawMessage `json:"ofp,omitempty"`
		Origin      *vamsys.Airport `json:"origin,omitempty"`
		Destination *vamsys.Airport `json:"destination,omitempty"`
	}{Booking: booking}
	reply.OFP, err = module.Vamsys.BookingOFP(ctx, token, booking.ID)
	if errors.Is(err, vamsys.ErrNotFound) {
		if module.OpsClientID == "" || module.OpsSecret == "" || booking.DepartureID <= 0 || booking.ArrivalID <= 0 {
			w.WriteHeader(http.StatusUnprocessableEntity)
			return
		}
		ops, err := module.Vamsys.OperationsToken(ctx, module.OpsClientID, module.OpsSecret)
		if err != nil {
			w.WriteHeader(http.StatusBadGateway)
			return
		}
		origin, fromErr := module.Vamsys.BookingAirport(ctx, ops, booking.DepartureID)
		destination, toErr := module.Vamsys.BookingAirport(ctx, ops, booking.ArrivalID)
		if fromErr != nil || toErr != nil {
			w.WriteHeader(http.StatusBadGateway)
			return
		}
		reply.Origin, reply.Destination = &origin, &destination
	} else if err != nil {
		bookingError(w, err)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(reply)
}

func bookingError(w http.ResponseWriter, err error) {
	if errors.Is(err, vamsys.ErrUnauthorized) {
		w.WriteHeader(http.StatusForbidden)
	} else {
		w.WriteHeader(http.StatusBadGateway)
	}
}

func (module *Module) bookingToken(ctx context.Context, r *http.Request, pilot Pilot) (string, error) {
	if !pilot.Authenticated || pilot.FlightToken == nil || pilot.VamsysPilotID <= 0 {
		return "", vamsys.ErrUnauthorized
	}
	valid := func(s Session) bool {
		return s.FlightToken != nil && (s.FlightToken.ExpiresIn <= 0 || time.Now().Unix()-s.FlightTokenAt < s.FlightToken.ExpiresIn-15)
	}
	if valid(pilot.Session) {
		return pilot.FlightToken.Access, nil
	}
	// Refresh grants may rotate. Serialize refreshes, then reread the current token before using it.
	module.refreshMu.Lock()
	defer module.refreshMu.Unlock()
	id, current, ok := module.Sessions.Load(r)
	if !ok || !current.Authenticated || current.FlightToken == nil {
		return "", vamsys.ErrUnauthorized
	}
	if valid(current) {
		return current.FlightToken.Access, nil
	}
	if current.FlightToken.Refresh == "" {
		return "", vamsys.ErrUnauthorized
	}
	token, err := module.Vamsys.RefreshPilotToken(ctx, module.ClientID, current.FlightToken.Refresh)
	if err != nil {
		if errors.Is(err, vamsys.ErrUnavailable) {
			return "", err
		}
		return "", vamsys.ErrUnauthorized
	}
	if token.Refresh == "" {
		token.Refresh = current.FlightToken.Refresh
	}
	if err := module.Sessions.Update(id, func(s *Session) error {
		s.FlightToken, s.FlightTokenAt = &token, time.Now().Unix()
		return nil
	}); err != nil {
		return "", err
	}
	return token.Access, nil
}
