package acars

import (
	"context"
	"log"
	"regexp"
	"strings"
	"time"

	"ijvefb/internal/kit/acarslog"
	"ijvefb/internal/kit/hoppie"
	"ijvefb/internal/kit/weather"
)

var weatherRequest = regexp.MustCompile(`^(WX|METAR|TAF)\s+([A-Z0-9]{4}(\s+[A-Z0-9]{4}){0,2})$`)

type Poller struct {
	Hoppie       hoppie.Client
	Weather      weather.Client
	Log          acarslog.JSONLog
	InboxEnabled bool
}

func (poller Poller) PollOnce(ctx context.Context) error {
	messages, err := poller.Hoppie.Poll(ctx)
	if err != nil {
		return err
	}
	for _, message := range messages {
		// a telex from our own station would make us reply to ourselves every poll
		if strings.EqualFold(message.From, poller.Hoppie.Station) {
			continue
		}
		if message.Type != "telex" {
			poller.record(message.From, "down", message.Type, message.Text)
			continue
		}
		match := weatherRequest.FindStringSubmatch(strings.ToUpper(message.Text))
		if match == nil && poller.InboxEnabled {
			if err := poller.Log.AppendInbox(acarslog.InboxMessage{Time: time.Now().Unix(), From: message.From, Text: message.Text}); err != nil {
				log.Printf("write ACARS inbox message from %q: %v", message.From, err)
			}
			continue
		}
		poller.record(message.From, "down", message.Type, message.Text)
		reply := `IJV OPS: MSG RCVD. SEND "WX WIII" FOR METAR/TAF (UP TO 3 STATIONS).`
		if match != nil {
			reply = poller.weatherReply(ctx, strings.Fields(match[2]))
		}
		reply = reply[:min(len(reply), 1500)]
		if err := poller.Hoppie.Send(ctx, message.From, reply); err != nil {
			log.Printf("reply to %q failed: %v", message.From, err)
			continue
		}
		poller.record(message.From, "up", "telex", reply)
	}
	return nil
}

func (poller Poller) weatherReply(ctx context.Context, airports []string) string {
	reports := make([]string, 0, len(airports))
	for _, airport := range airports {
		report := poller.Weather.Briefing(ctx, airport)
		if report == "" {
			report = "NO WX AVBL FOR " + airport
		}
		reports = append(reports, report)
	}
	return strings.Join(reports, " ")
}

func (poller Poller) record(callsign, direction, kind, text string) {
	entry := acarslog.Entry{Time: time.Now().Unix(), Dir: direction, Type: kind, Text: text}
	if err := poller.Log.Append(callsign, entry); err != nil {
		log.Printf("write ACARS log for %q: %v", callsign, err)
	}
}
