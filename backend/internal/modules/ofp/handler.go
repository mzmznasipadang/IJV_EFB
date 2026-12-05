// Package ofp turns the pilot's SimBrief dispatch into the IJV briefing PDF via the private renderer.
package ofp

import (
	"encoding/json"
	"io"
	"log"
	"net/http"
	"regexp"
	"strconv"

	"ijvefb/internal/kit/ofprender"
	"ijvefb/internal/modules/auth"
)

const maxPayload = 5 << 20

var unsafeFilename = regexp.MustCompile(`[^A-Za-z0-9_.-]`)

type Handler struct {
	Renderer ofprender.Client
}

func (handler Handler) Register(mux *http.ServeMux, sessions *auth.Module) {
	mux.Handle("/ops/generate_pdf.php", sessions.Require(http.HandlerFunc(handler.generate), func(w http.ResponseWriter, _ *http.Request) {
		plain(w, http.StatusUnauthorized, "Sign in to the EFB before generating a PDF.")
	}))
}

func (handler Handler) generate(w http.ResponseWriter, r *http.Request) {
	payload, err := io.ReadAll(io.LimitReader(r.Body, maxPayload+1))
	if err != nil || len(payload) > maxPayload {
		log.Printf("OFP payload unreadable or too large (%d bytes, %v)", len(payload), err)
		failed(w)
		return
	}
	var dispatch, general map[string]json.RawMessage
	if json.Unmarshal(payload, &dispatch) != nil || json.Unmarshal(dispatch["general"], &general) != nil || general == nil {
		plain(w, http.StatusBadRequest, "Error: Payload mapping failed. Ensure dispatch is downlinked first.")
		return
	}
	if handler.Renderer.URL == "" || handler.Renderer.Token == "" {
		log.Print("OFP renderer not configured")
		failed(w)
		return
	}
	pdf, err := handler.Renderer.Render(r.Context(), payload)
	if err != nil {
		log.Printf("OFP renderer unavailable (%v)", err)
		failed(w)
		return
	}
	name := unsafeFilename.ReplaceAllString(phpString(general["icao_airline"], "FLIGHT")+phpString(general["flight_number"], "PLAN"), "") + "_Briefing.pdf"
	w.Header().Set("Content-Type", "application/pdf")
	w.Header().Set("Content-Disposition", `inline; filename="`+name+`"`)
	w.Header().Set("Content-Length", strconv.Itoa(len(pdf)))
	_, _ = w.Write(pdf)
}

// phpString converts a JSON value the way PHP's `?? fallback` and string concatenation did.
func phpString(raw json.RawMessage, fallback string) string {
	var text string
	switch {
	case len(raw) == 0 || string(raw) == "null":
		return fallback
	case json.Unmarshal(raw, &text) == nil:
		return text
	case raw[0] == '{' || raw[0] == '[':
		return "Array"
	case string(raw) == "true":
		return "1"
	case string(raw) == "false":
		return ""
	default:
		return string(raw) // a number literal
	}
}

func failed(w http.ResponseWriter) {
	plain(w, http.StatusBadGateway, "The OFP renderer is unavailable. Try again shortly.")
}

func plain(w http.ResponseWriter, status int, text string) {
	w.Header().Set("Content-Type", "text/plain; charset=utf-8")
	w.WriteHeader(status)
	_, _ = io.WriteString(w, text)
}
