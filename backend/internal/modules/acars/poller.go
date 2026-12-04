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
	Hoppie  hoppie.Client
	Weather weather.Client
	Log     acarslog.JSONLog
}

func (poller Poller) PollOnce(ctx context.Context) error {
	messages, err := poller.Hoppie.Poll(ctx)
	if err != nil {
		return err
	}
	for _, message := range messages {
		poller.record(message.From, "down", message.Type, message.Text)
		if message.Type != "telex" {
			continue
		}
		reply := poller.reply(ctx, message.Text)
		reply = reply[:min(len(reply), 1500)]
		if err := poller.Hoppie.Send(ctx, message.From, reply); err != nil {
			log.Printf("reply to %q failed: %v", message.From, err)
			continue
		}
		poller.record(message.From, "up", "telex", reply)
	}
	return nil
}

func (poller Poller) reply(ctx context.Context, text string) string {
	match := weatherRequest.FindStringSubmatch(strings.ToUpper(text))
	if match == nil {
		return `IJV OPS: MSG RCVD. SEND "WX WIII" FOR METAR/TAF (UP TO 3 STATIONS).`
	}
	airports := strings.Fields(match[2])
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
