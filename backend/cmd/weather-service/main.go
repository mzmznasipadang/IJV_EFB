package main

import (
	"log"
	"net/http"
	"time"

	"ijvefb/internal/kit/weather"
	"ijvefb/internal/modules/aviationweather"
)

func main() {
	client := weather.Client{
		BaseURL: weather.BaseURL,
		HTTP: &http.Client{
			Timeout: 15 * time.Second,
			CheckRedirect: func(*http.Request, []*http.Request) error {
				return http.ErrUseLastResponse
			},
		},
	}
	server := http.Server{
		Addr:              ":8080",
		Handler:           aviationweather.NewHandler(client),
		ReadHeaderTimeout: 5 * time.Second,
		WriteTimeout:      20 * time.Second,
		IdleTimeout:       30 * time.Second,
	}
	log.Fatal(server.ListenAndServe())
}
