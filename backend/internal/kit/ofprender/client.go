// Package ofprender calls the private OFP renderer, which turns a SimBrief dispatch into a briefing PDF.
package ofprender

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
)

const maxPDF = 50 << 20

type Client struct {
	HTTP  *http.Client
	URL   string
	Token string
}

// Render posts the dispatch JSON and returns the PDF; anything but HTTP 200 with a %PDF body is an error.
func (client Client) Render(ctx context.Context, payload []byte) ([]byte, error) {
	request, err := http.NewRequestWithContext(ctx, http.MethodPost, client.URL, bytes.NewReader(payload))
	if err != nil {
		return nil, err
	}
	request.Header.Set("Content-Type", "application/json")
	request.Header.Set("X-Render-Token", client.Token)
	response, err := client.HTTP.Do(request)
	if err != nil {
		return nil, err
	}
	defer response.Body.Close()
	if response.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("HTTP %d", response.StatusCode)
	}
	pdf, err := io.ReadAll(io.LimitReader(response.Body, maxPDF+1))
	if err != nil {
		return nil, err
	}
	if len(pdf) > maxPDF {
		return nil, errors.New("PDF exceeds 50 MiB")
	}
	if !bytes.HasPrefix(pdf, []byte("%PDF")) {
		return nil, errors.New("reply is not a PDF")
	}
	return pdf, nil
}
