package acars

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log"
	"net/http"
	"slices"
	"strings"
	"time"

	"ijvefb/internal/core"
	"ijvefb/internal/kit/acarslog"
	"ijvefb/internal/kit/hoppie"
	"ijvefb/internal/kit/vamsys"
	"ijvefb/internal/modules/auth"
)

const (
	maxBody      = 8192
	telexEvery   = 10 // seconds between telexes per session
	staffTimeout = 7 * time.Second
)

var errTooSoon = errors.New("telex rate limit")

// Web serves the EFB's ACARS endpoints: pilot telex uplink and history, and the staff Inbox.
// The Hoppie logon never leaves the server.
type Web struct {
	Hoppie hoppie.Client
	Vatsim hoppie.Client
	Log    acarslog.JSONLog
	Staff  Staff
}

// Staff configures the Inbox check against vAMSYS Operations; the zero value disables the Inbox.
type Staff struct {
	Vamsys   vamsys.Client
	ClientID string
	Secret   string
	RankID   int64
}

func (staff Staff) Configured() bool {
	return staff.ClientID != "" && staff.Secret != "" && staff.RankID >= 1
}

// allowed asks vAMSYS Operations afresh; an error means access could not be checked.
func (staff Staff) allowed(ctx context.Context, pilot auth.Session) (bool, error) {
	if !staff.Configured() || pilot.VamsysAirlineID == nil {
		return false, nil
	}
	tokenCtx, cancel := context.WithTimeout(ctx, staffTimeout)
	defer cancel()
	token, err := staff.Vamsys.OperationsToken(tokenCtx, staff.ClientID, staff.Secret)
	if err != nil {
		return false, err
	}
	profileCtx, cancel := context.WithTimeout(ctx, staffTimeout)
	defer cancel()
	profile, err := staff.Vamsys.OperationsPilot(profileCtx, token, pilot.VamsysPilotID)
	if err != nil {
		return false, err
	}
	return core.InboxAllowed(profile, pilot.VamsysPilotID, pilot.VamsysUserID, *pilot.VamsysAirlineID, staff.RankID), nil
}

// telex is a telex or reply body; fields that are not JSON strings stay empty.
type telex struct {
	To      string `json:"to"`
	Text    string `json:"text"`
	Network string `json:"network"`
}

func readTelex(w http.ResponseWriter, r *http.Request, mediaError string) (telex, bool) {
	mediaType, _, _ := strings.Cut(r.Header.Get("Content-Type"), ";")
	if strings.ToLower(strings.TrimSpace(mediaType)) != "application/json" {
		writeJSON(w, http.StatusUnsupportedMediaType, map[string]string{"error": mediaError})
		return telex{}, false
	}
	data, _ := io.ReadAll(io.LimitReader(r.Body, maxBody))
	var body telex
	_ = json.Unmarshal(data, &body) // a malformed or cut-off body leaves both fields empty
	return body, true
}
func (web Web) client(network string) (hoppie.Client, bool) {
	switch network {
	case "", "ivao":
		return web.Hoppie, web.Hoppie.Logon != ""
	case "vatsim":
		return web.Vatsim, web.Vatsim.Logon != ""
	default:
		return hoppie.Client{}, false
	}
}

func (web Web) networkLog(network string) acarslog.JSONLog {
	log := web.Log
	log.Network = network
	return log
}


// Telex is ?hoppie: GET reads a callsign's history, POST uplinks a telex from the ops station.
func (web Web) Telex(w http.ResponseWriter, r *http.Request) {
	if web.Hoppie.Logon == "" && web.Vatsim.Logon == "" {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "Hoppie ACARS is not configured on this EFB."})
		return
	}
	if r.Method != http.MethodPost {
		network := r.URL.Query().Get("network")
		if _, ok := web.client(network); !ok {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Invalid or unavailable ACARS network."})
			return
		}
		history, err := web.networkLog(network).History(strings.ToUpper(r.URL.Query().Get("callsign")))
		if err != nil {
			history = []byte("[]")
		}
		writeRaw(w, http.StatusOK, history)
		return
	}
	body, ok := readTelex(w, r, "Telex requires a JSON request.")
	if !ok {
		return
	}
	client, available := web.client(body.Network)
	if !available {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Invalid or unavailable ACARS network."})
		return
	}
	to := strings.ToUpper(strings.Trim(body.To, " \t\n\r\x00\v"))
	text, textOK := core.TelexText(body.Text)
	if !core.ValidCallsign(to) || core.IsStation(to, client.Station) || !textOK {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Invalid callsign or message."})
		return
	}
	now := time.Now().Unix()
	// Recorded before sending so Hoppie failures count too, and a broken uplink is not hammered.
	err := auth.FromContext(r.Context()).Update(func(s *auth.Session) error {
		if now-s.TelexAt < telexEvery {
			return errTooSoon
		}
		s.TelexAt = now
		return nil
	})
	if errors.Is(err, errTooSoon) {
		writeJSON(w, http.StatusTooManyRequests, map[string]string{"error": "Wait a few seconds before sending another telex."})
		return
	}
	if err != nil {
		log.Printf("record telex time: %v", err)
	}
	// Once sent, finish logging even if the pilot leaves; the HTTP client timeout bounds the call.
	ctx := context.WithoutCancel(r.Context())
	if err := client.Send(ctx, to, text); err != nil {
		message := "Hoppie ACARS did not respond."
		if rejected, ok := errors.AsType[*hoppie.RejectedError](err); ok {
			message = rejected.Reply
		}
		writeJSON(w, http.StatusBadGateway, map[string]string{"error": message})
		return
	}
	if err := web.networkLog(body.Network).Append(to, acarslog.Entry{Time: now, Dir: "up", Type: "telex", Text: text}); err != nil {
		log.Printf("write ACARS log for %q: %v", to, err)
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

// Inbox is ?acars_inbox: the private staff Inbox, outside callsign history, behind a fresh staff check.
func (web Web) Inbox(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	if r.Method != http.MethodGet && r.Method != http.MethodPost {
		w.Header().Set("Allow", "GET, POST")
		writeJSON(w, http.StatusMethodNotAllowed, map[string]string{"error": "Method not allowed."})
		return
	}
	pilot := auth.FromContext(r.Context())
	allowed, err := false, error(nil)
	if pilot.AcarsPref == "hoppie" && (web.Hoppie.Logon != "" || web.Vatsim.Logon != "") {
		allowed, err = web.Staff.allowed(r.Context(), pilot.Session)
	}
	if err != nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "Could not verify staff access with vAMSYS."})
		return
	}
	if !allowed {
		writeJSON(w, http.StatusForbidden, map[string]string{"error": "Staff access required."})
		return
	}
	inbox, err := web.Log.Inbox()
	if err != nil {
		log.Printf("read ACARS inbox: %v", err)
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "ACARS inbox is unavailable."})
		return
	}
	if r.Method == http.MethodGet {
		writeRaw(w, http.StatusOK, inbox)
		return
	}
	body, ok := readTelex(w, r, "Replies require a JSON request.")
	if !ok {
		return
	}
	client, available := web.client(body.Network)
	if !available {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Invalid or unavailable ACARS network."})
		return
	}
	to := body.To
	text, textOK := core.TelexText(body.Text)
	if to == "" || !textOK {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Invalid reply recipient or message."})
		return
	}
	var messages []acarslog.InboxMessage
	if err := json.Unmarshal(inbox, &messages); err != nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "ACARS inbox is unavailable."})
		return
	}
	if !slices.ContainsFunc(messages, func(message acarslog.InboxMessage) bool {
		return message.From == to && (message.Network == body.Network || (message.Network == "" || message.Network == "ivao") && body.Network == "")
	}) {
		writeJSON(w, http.StatusConflict, map[string]string{"error": "That sender is no longer in the Inbox. Cancel the reply and refresh."})
		return
	}
	// Staff replies go to Hoppie, not the pilot-facing callsign history.
	if err := client.Send(context.WithoutCancel(r.Context()), to, text); err != nil {
		message := "Hoppie did not respond. Check before resending."
		if _, ok := errors.AsType[*hoppie.RejectedError](err); ok {
			message = "Hoppie rejected the reply. Check the recipient before retrying."
		}
		writeJSON(w, http.StatusBadGateway, map[string]string{"error": message})
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func writeJSON(w http.ResponseWriter, status int, value any) {
	data, _ := json.Marshal(value)
	writeRaw(w, status, data)
}

func writeRaw(w http.ResponseWriter, status int, data []byte) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_, _ = w.Write(data)
}
