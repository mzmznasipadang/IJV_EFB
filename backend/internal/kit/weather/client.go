package weather

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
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

// Briefing returns the raw METAR and/or TAF for airport; kind is the telex keyword WX, METAR or TAF.
func (client Client) Briefing(ctx context.Context, kind, airport string) string {
	var metar, taf string
	if kind != "TAF" {
		metar = client.report(ctx, "metar", airport)
	}
	if kind != "METAR" {
		taf = client.report(ctx, "taf", airport)
	}
	return strings.TrimSpace(metar + " " + taf)
}

func (client Client) report(ctx context.Context, kind, airport string) string {
	query := url.Values{"ids": {airport}, "format": {"raw"}}
	response, err := client.get(ctx, kind, query)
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

func (client Client) JSONReport(ctx context.Context, kind, airport string) ([]byte, error) {
	return client.jsonArray(ctx, kind, url.Values{"ids": {airport}, "format": {"json"}})
}

func (client Client) InternationalSIGMETs(ctx context.Context) ([]byte, error) {
	return client.jsonArray(ctx, "isigmet", url.Values{"format": {"json"}})
}

func (client Client) jsonArray(ctx context.Context, kind string, query url.Values) ([]byte, error) {
	response, err := client.get(ctx, kind, query)
	if err != nil {
		return nil, err
	}
	defer response.Body.Close()
	switch response.StatusCode {
	case http.StatusNoContent:
		return []byte("[]"), nil
	case http.StatusOK:
	default:
		return nil, fmt.Errorf("aviation weather %s: HTTP %d", kind, response.StatusCode)
	}
	const limit = 8 << 20
	data, err := io.ReadAll(io.LimitReader(response.Body, limit+1))
	if err != nil {
		return nil, err
	}
	if len(data) > limit {
		return nil, fmt.Errorf("aviation weather %s: response exceeds %d bytes", kind, limit)
	}
	data = bytes.TrimSpace(data)
	if len(data) == 0 || data[0] != '[' || !json.Valid(data) {
		return nil, fmt.Errorf("aviation weather %s: expected a JSON array", kind)
	}
	return data, nil
}

func (client Client) get(ctx context.Context, kind string, query url.Values) (*http.Response, error) {
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, client.BaseURL+"/"+kind+"?"+query.Encode(), nil)
	if err != nil {
		return nil, err
	}
	request.Header.Set("User-Agent", "WebEFBFlightDeck/2.0")
	return client.HTTP.Do(request)
}
