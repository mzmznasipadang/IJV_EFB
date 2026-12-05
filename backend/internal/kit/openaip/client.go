// Package openaip fetches openAIP aviation map tiles.
package openaip

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
)

const (
	BaseURL  = "https://api.tiles.openaip.net/api/data/openaip"
	maxBytes = 1 << 20
)

var pngMagic = []byte("\x89PNG\r\n\x1a\n")

type Client struct {
	HTTP    *http.Client
	BaseURL string
	Key     string
}

// Tile returns one PNG tile; anything that is not a PNG of at most 1 MiB is an error.
func (client Client) Tile(ctx context.Context, z, x, y int) ([]byte, error) {
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, fmt.Sprintf("%s/%d/%d/%d.png", client.BaseURL, z, x, y), nil)
	if err != nil {
		return nil, err
	}
	request.Header.Set("X-OpenAIP-API-Key", client.Key)
	request.Header.Set("Accept", "image/png")
	response, err := client.HTTP.Do(request)
	if err != nil {
		return nil, err
	}
	defer response.Body.Close()
	if response.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("openAIP HTTP status %d", response.StatusCode)
	}
	data, err := io.ReadAll(io.LimitReader(response.Body, maxBytes+1))
	if err != nil {
		return nil, err
	}
	if len(data) > maxBytes || !bytes.HasPrefix(data, pngMagic) {
		return nil, errors.New("openAIP tile is not a PNG of at most 1 MiB")
	}
	return data, nil
}
