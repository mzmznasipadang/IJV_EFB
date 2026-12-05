package main

import (
	"context"
	"log"
	"math/rand/v2"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"ijvefb/internal/kit/acarslog"
	"ijvefb/internal/kit/hoppie"
	"ijvefb/internal/kit/weather"
	"ijvefb/internal/modules/acars"
)

func main() {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	logon := os.Getenv("HOPPIE_LOGON")
	if logon == "" {
		log.Print("HOPPIE_LOGON unset, poller idle")
		<-ctx.Done()
		return
	}
	station := os.Getenv("HOPPIE_STATION")
	if station == "" {
		station = "IJVOPS"
	}
	if err := os.MkdirAll(acarslog.DefaultDir, 0o755); err != nil {
		log.Fatalf("prepare ACARS log directory: %v", err)
	}
	client := &http.Client{
		Timeout: 15 * time.Second,
		CheckRedirect: func(*http.Request, []*http.Request) error {
			return http.ErrUseLastResponse
		},
	}
	poller := acars.Poller{
		Hoppie:       hoppie.Client{HTTP: client, URL: hoppie.Endpoint, Station: station, Logon: logon},
		Weather:      weather.Client{HTTP: client, BaseURL: weather.BaseURL},
		Log:          acarslog.JSONLog{Dir: acarslog.DefaultDir, Network: os.Getenv("HOPPIE_NETWORK")},
		InboxEnabled: os.Getenv("ACARS_STAFF_INBOX_ENABLED") == "1",
	}
	for ctx.Err() == nil {
		if err := poller.PollOnce(ctx); err != nil && ctx.Err() == nil {
			log.Printf("Hoppie poll: %v", err)
		}
		// Hoppie requests a randomized interval of 45 to 75 seconds.
		timer := time.NewTimer(time.Duration(45+rand.IntN(31)) * time.Second)
		select {
		case <-ctx.Done():
			timer.Stop()
			return
		case <-timer.C:
		}
	}
}
