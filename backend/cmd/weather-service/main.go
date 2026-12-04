package main

import (
	"log"
	"net/http"
	"time"

	"ijvefb/internal/kit/ourairports"
	"ijvefb/internal/kit/weather"
	"ijvefb/internal/modules/airports"
	"ijvefb/internal/modules/aviationweather"
)

func main() {
	client := &http.Client{
		Timeout: 15 * time.Second,
		CheckRedirect: func(*http.Request, []*http.Request) error {
			return http.ErrUseLastResponse
		},
	}
	mux := http.NewServeMux()
	mux.Handle("/", aviationweather.NewHandler(weather.Client{HTTP: client, BaseURL: weather.BaseURL}))
	airports.RegisterRoutes(mux, ourairports.Client{HTTP: client, BaseURL: ourairports.BaseURL})
	server := http.Server{
		Addr:              ":8080",
		Handler:           mux,
		ReadHeaderTimeout: 5 * time.Second,
		WriteTimeout:      33 * time.Second, // cold diversion lookup can fetch two CSV catalogs
		IdleTimeout:       30 * time.Second,
	}
	log.Fatal(server.ListenAndServe())
}
