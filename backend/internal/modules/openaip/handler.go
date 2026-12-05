// Package openaip proxies openAIP map tiles so the API key stays on the server.
package openaip

import (
	"log"
	"net/http"
	"regexp"
	"strconv"

	"ijvefb/internal/kit/openaip"
)

var tilePattern = regexp.MustCompile(`^(\d{1,2})/(\d{1,6})/(\d{1,6})$`)

type Handler struct {
	Client openaip.Client
}

// Tile is ?openaip_tile=z/x/y.
func (handler Handler) Tile(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		w.Header().Set("Allow", http.MethodGet)
		w.WriteHeader(http.StatusMethodNotAllowed)
		return
	}
	z, x, y, ok := parseTile(r.URL.Query().Get("openaip_tile"))
	if !ok {
		w.WriteHeader(http.StatusBadRequest)
		return
	}
	if handler.Client.Key == "" {
		w.WriteHeader(http.StatusServiceUnavailable)
		return
	}
	png, err := handler.Client.Tile(r.Context(), z, x, y)
	if err != nil {
		log.Printf("openAIP tile %d/%d/%d: %v", z, x, y, err)
		w.WriteHeader(http.StatusBadGateway)
		return
	}
	w.Header().Set("Content-Type", "image/png")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Cache-Control", "private, max-age=3600")
	_, _ = w.Write(png)
}

// parseTile accepts zoom 2 to 19 with x and y inside that zoom's grid.
func parseTile(tile string) (z, x, y int, ok bool) {
	match := tilePattern.FindStringSubmatch(tile)
	if match == nil {
		return 0, 0, 0, false
	}
	z, _ = strconv.Atoi(match[1])
	x, _ = strconv.Atoi(match[2])
	y, _ = strconv.Atoi(match[3])
	return z, x, y, z >= 2 && z <= 19 && x < 1<<z && y < 1<<z
}
