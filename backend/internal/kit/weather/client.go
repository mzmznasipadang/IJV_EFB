package weather

import (
	"context"
	"io"
	"net/http"
	"net/url"
	"strings"
)

const BaseURL = "https://aviationweather.gov/api/data"

type Client struct {
	HTTP    *http.Client
	BaseURL string
}

func (client Client) Briefing(ctx context.Context, airport string) string {
	metar := client.report(ctx, "metar", airport)
	taf := client.report(ctx, "taf", airport)
	return strings.TrimSpace(metar + " " + taf)
}

func (client Client) report(ctx context.Context, kind, airport string) string {
	query := url.Values{"ids": {airport}, "format": {"raw"}}
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, client.BaseURL+"/"+kind+"?"+query.Encode(), nil)
	if err != nil {
		return ""
	}
	request.Header.Set("User-Agent", "WebEFBFlightDeck/2.0")
	response, err := client.HTTP.Do(request)
	if err != nil {
		return ""
	}
	defer response.Body.Close()
	if response.StatusCode != http.StatusOK {
		return ""
	}
	data, err := io.ReadAll(io.LimitReader(response.Body, 16<<10))
	if err != nil {
		return ""
	}
	return strings.TrimSpace(string(data))
}
