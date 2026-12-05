package flightprogress

import (
	"context"
	"encoding/json"
	"net/http"
	"regexp"
	"strings"
	"time"

	"ijvefb/internal/kit/vamsys"
	"ijvefb/internal/modules/auth"
)

var (
	flightCode = regexp.MustCompile(`^[A-Z0-9]{1,16}$`)
	icaoCode   = regexp.MustCompile(`^[A-Z0-9]{4}$`)
)

type Web struct {
	Vamsys           vamsys.Client
	ClientID, Secret string
}

func (web Web) Configured() bool { return web.ClientID != "" && web.Secret != "" }

func (web Web) Get(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	pilot := auth.FromContext(r.Context())
	if !pilot.Authenticated {
		w.WriteHeader(http.StatusUnauthorized)
		return
	}
	query := r.URL.Query()
	read := func(key string) string { return strings.ToUpper(strings.TrimSpace(query.Get(key))) }
	dispatch := vamsys.Dispatch{Code: read("flight_progress"), Number: read("number"), From: read("from"), To: read("to")}
	if !flightCode.MatchString(dispatch.Code) || !flightCode.MatchString(dispatch.Number) || !icaoCode.MatchString(dispatch.From) || !icaoCode.MatchString(dispatch.To) {
		w.WriteHeader(http.StatusBadRequest)
		return
	}
	if !web.Configured() || pilot.VamsysPilotID <= 0 || pilot.PilotCallsign == "" {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 8*time.Second)
	defer cancel()
	token, err := web.Vamsys.OperationsToken(ctx, web.ClientID, web.Secret)
	if err != nil {
		w.WriteHeader(http.StatusBadGateway)
		return
	}
	live, err := web.Vamsys.LiveProgress(ctx, token, pilot.VamsysPilotID, pilot.PilotCallsign, dispatch)
	if err != nil {
		w.WriteHeader(http.StatusBadGateway)
		return
	}
	if live == nil {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(live)
}
