package acars

import (
	"context"
	"log"
	"regexp"
	"strings"
	"time"

	"ijvefb/internal/core"
	"ijvefb/internal/kit/acarslog"
	"ijvefb/internal/kit/hoppie"
	"ijvefb/internal/kit/weather"
)

var weatherRequest = regexp.MustCompile(`^(WX|METAR|TAF)\s+([A-Z0-9]{4}(\s+[A-Z0-9]{4}){0,2})$`)

const (
	maxReply    = 1500
	truncMarker = " TRUNC"
)

type Poller struct {
	Hoppie       hoppie.Client
	Weather      weather.Client
	Log          acarslog.JSONLog
	InboxEnabled bool
}
func (poller Poller) network() string {
	if poller.Log.Network == "vatsim" {
		return "vatsim"
	}
	return "ivao"
}

func (poller Poller) PollOnce(ctx context.Context) error {
	messages, err := poller.Hoppie.Poll(ctx)
	if err != nil {
		return err
	}
	// Hoppie already dequeued these; finish replying even if shutdown starts (HTTP timeout still bounds each call).
	ctx = context.WithoutCancel(ctx)
	for _, message := range messages {
		// a telex from our own station would make us reply to ourselves every poll
		if core.IsStation(message.From, poller.Hoppie.Station) {
			continue
		}
		if message.Type != "telex" {
			poller.record(message.From, "down", message.Type, message.Text)
			continue
		}
		match := weatherRequest.FindStringSubmatch(strings.ToUpper(message.Text))
		if match == nil && poller.InboxEnabled {
			if err := poller.Log.AppendInbox(acarslog.InboxMessage{Time: time.Now().Unix(), From: message.From, Text: message.Text, Network: poller.network()}); err != nil {
				log.Printf("write ACARS inbox message from %q: %v", message.From, err)
			}
			continue
		}
		poller.record(message.From, "down", message.Type, message.Text)
		reply := `IJV OPS: MSG RCVD. SEND "WX WIII" FOR METAR/TAF (UP TO 3 STATIONS).`
		if match != nil {
			reply = poller.weatherReply(ctx, match[1], strings.Fields(match[2]))
		}
		if err := poller.Hoppie.Send(ctx, message.From, reply); err != nil {
			log.Printf("reply to %q failed: %v", message.From, err)
			continue
		}
		poller.record(message.From, "up", "telex", reply)
	}
	return nil
}

func (poller Poller) weatherReply(ctx context.Context, kind string, airports []string) string {
	reports := make([]string, 0, len(airports))
	for _, airport := range airports {
		report := poller.Weather.Briefing(ctx, kind, airport)
		if report == "" {
			report = "NO WX AVBL FOR " + airport
		}
		reports = append(reports, report)
	}
	if reply := strings.Join(reports, " "); len(reply) <= maxReply {
		return reply
	}
	reply := ""
	for _, report := range reports {
		next := report
		if reply != "" {
			next = reply + " " + report
		}
		if len(next)+len(truncMarker) > maxReply {
			break
		}
		reply = next
	}
	if reply == "" {
		// the first report alone is too long for one telex, so it can only be hard-cut
		reply = reports[0][:maxReply-len(truncMarker)]
	}
	return reply + truncMarker
}

func (poller Poller) record(callsign, direction, kind, text string) {
	entry := acarslog.Entry{Time: time.Now().Unix(), Dir: direction, Type: kind, Text: text}
	if err := poller.Log.Append(callsign, entry); err != nil {
		log.Printf("write ACARS log for %q: %v", callsign, err)
	}
}
