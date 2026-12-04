package airports

import (
	"cmp"
	"context"
	"fmt"
	"math"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"

	"ijvefb/internal/kit/ourairports"
)

const (
	catalogTTL       = 7 * 24 * time.Hour
	catalogRetry     = 30 * time.Second
	maxCandidates    = 40
	radiansPerDegree = math.Pi / 180
)

var (
	lookupCode    = regexp.MustCompile(`^[A-Z0-9]{4}$`)
	diversionCode = regexp.MustCompile(`^[A-Z]{4}$`)
)

type coordinates struct {
	Code string  `json:"icaoId"`
	Lat  float64 `json:"lat"`
	Lon  float64 `json:"lon"`
}

type lookupEntry struct {
	point    coordinates
	official bool
}

type runway struct {
	Ident    string `json:"ident"`
	LengthFt *int   `json:"lengthFt"`
	WidthFt  *int   `json:"widthFt"`
	Surface  string `json:"surface"`
	Lighted  bool   `json:"lighted"`
	Closed   bool   `json:"closed"`
}

type candidate struct {
	id          int
	ICAO        string   `json:"icao"`
	Name        string   `json:"name"`
	Lat         float64  `json:"lat"`
	Lon         float64  `json:"lon"`
	ElevationFt *int     `json:"elevationFt"`
	Type        string   `json:"type"`
	Runways     []runway `json:"runways"`
}

type airportIndex struct {
	points     map[string]lookupEntry
	candidates []candidate
}

type cache[T any] struct {
	mu        sync.Mutex
	data      *T
	nextFetch time.Time
}

func (cache *cache[T]) get(ctx context.Context, now func() time.Time, load func(context.Context) (T, error)) *T {
	cache.mu.Lock()
	defer cache.mu.Unlock()
	if !now().Before(cache.nextFetch) {
		// The HTTP client's timeout bounds refreshes shared by multiple callers.
		data, err := load(context.WithoutCancel(ctx))
		if err != nil {
			cache.nextFetch = now().Add(catalogRetry)
		} else {
			cache.data = &data
			cache.nextFetch = now().Add(catalogTTL)
		}
	}
	return cache.data
}

type catalog struct {
	source   ourairports.Client
	now      func() time.Time
	airports cache[airportIndex]
	runways  cache[map[int][]runway]
}

func (catalog *catalog) loadAirports(ctx context.Context) (airportIndex, error) {
	data := airportIndex{points: make(map[string]lookupEntry)}
	columns := []string{"id", "ident", "icao_code", "type", "name", "latitude_deg", "longitude_deg", "elevation_ft"}
	err := catalog.source.Read(ctx, "airports", columns, func(row []string) {
		lat, latOK := numberInRange(row[5], -90, 90)
		lon, lonOK := numberInRange(row[6], -180, 180)
		if !latOK || !lonOK {
			return
		}
		ident, official := row[1], row[2]
		code := official
		if code == "" {
			code = ident
		}
		// Prefer the first valid official entry, otherwise keep the last matching ident.
		if lookupCode.MatchString(code) && !data.points[code].official {
			data.points[code] = lookupEntry{point: coordinates{Code: code, Lat: lat, Lon: lon}, official: official != ""}
		}
		kind := row[3]
		if kind != "large_airport" && kind != "medium_airport" {
			return
		}
		code = official
		if !diversionCode.MatchString(code) {
			code = ident
		}
		id, err := strconv.Atoi(row[0])
		if err != nil || !diversionCode.MatchString(code) {
			return
		}
		data.candidates = append(data.candidates, candidate{
			id: id, ICAO: code, Name: row[4], Lat: lat, Lon: lon, ElevationFt: optionalInt(row[7]), Type: kind,
		})
	})
	if err == nil && len(data.points) == 0 {
		err = fmt.Errorf("OurAirports: no usable airport coordinates")
	}
	return data, err
}

func (catalog *catalog) loadRunways(ctx context.Context) (map[int][]runway, error) {
	data := make(map[int][]runway)
	columns := []string{"airport_ref", "length_ft", "width_ft", "surface", "lighted", "closed", "le_ident", "he_ident"}
	err := catalog.source.Read(ctx, "runways", columns, func(row []string) {
		ref, err := strconv.Atoi(row[0])
		if err != nil {
			return
		}
		data[ref] = append(data[ref], runway{
			Ident: strings.Trim(row[6]+"/"+row[7], "/"), LengthFt: optionalInt(row[1]), WidthFt: optionalInt(row[2]),
			Surface: row[3], Lighted: row[4] == "1", Closed: row[5] == "1",
		})
	})
	if err == nil && len(data) == 0 {
		err = fmt.Errorf("OurAirports: no usable runways")
	}
	return data, err
}

func optionalInt(text string) *int {
	value, err := strconv.Atoi(strings.TrimSpace(text))
	if err != nil {
		return nil
	}
	return &value
}

func numberInRange(text string, low, high float64) (float64, bool) {
	value, err := strconv.ParseFloat(strings.TrimSpace(text), 64)
	return value, err == nil && value >= low && value <= high
}

func nearest(airports []candidate, runways map[int][]runway, lat, lon, radius float64) []candidate {
	type match struct {
		index    int
		distance float64
	}
	var matches []match
	cosLat := math.Cos(lat * radiansPerDegree)
	for i, airport := range airports {
		dLat := math.Sin((airport.Lat - lat) * radiansPerDegree / 2)
		dLon := math.Sin((airport.Lon - lon) * radiansPerDegree / 2)
		h := dLat*dLat + cosLat*math.Cos(airport.Lat*radiansPerDegree)*dLon*dLon
		distance := 2 * 3440.065 * math.Asin(math.Min(1, math.Sqrt(h)))
		if distance <= radius {
			matches = append(matches, match{index: i, distance: distance})
		}
	}
	slices.SortStableFunc(matches, func(a, b match) int { return cmp.Compare(a.distance, b.distance) })
	if len(matches) > maxCandidates {
		matches = matches[:maxCandidates]
	}
	result := make([]candidate, len(matches))
	for i, match := range matches {
		airport := airports[match.index]
		airport.Runways = runways[airport.id]
		if airport.Runways == nil {
			airport.Runways = []runway{}
		}
		result[i] = airport
	}
	return result
}
