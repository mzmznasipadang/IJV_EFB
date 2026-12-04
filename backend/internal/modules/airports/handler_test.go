package airports

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"
	"time"

	"ijvefb/internal/kit/ourairports"
)

const airportHeader = "id,ident,icao_code,type,name,latitude_deg,longitude_deg,elevation_ft\n"
const runwayHeader = "airport_ref,length_ft,width_ft,surface,lighted,closed,le_ident,he_ident\n"

const airportCSV = airportHeader + `1,WIII,,small_airport,Ident fallback,-6.2,106.9,
2,AAA,WIII,large_airport,"Jakarta, Soekarno-Hatta",-6.126,106.656,34
3,WIRR,,medium_airport,Fallback airport,-6.11,106.72,
4,ZZ11,INVALID,medium_airport,Not an ICAO,-6.13,106.67,18
5,AGGH,AGGH,large_airport,Outside radius,-9.43,160.05,28
6,WIII,WIII,medium_airport,Later official match,-6.2,106.90,12
7,Q123,,small_airport,Numeric ident,1,2,
`

const runwayCSV = runwayHeader + `2,12008,197,concrete,1,0,07L,25R
2,,,grass,0,1,,25
1,4000,75,asphalt,0,0,01,19
`

type fixtureTransport func(*http.Request) (*http.Response, error)

func (fixture fixtureTransport) RoundTrip(request *http.Request) (*http.Response, error) {
	return fixture(request)
}

func fixtureClient(transport fixtureTransport) ourairports.Client {
	return ourairports.Client{HTTP: &http.Client{Transport: transport}, BaseURL: "https://airports.test"}
}

func csvResponse(status int, data string) (*http.Response, error) {
	return &http.Response{StatusCode: status, Body: io.NopCloser(strings.NewReader(data))}, nil
}

func get(t *testing.T, handler http.Handler, path string, status int) string {
	t.Helper()
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, httptest.NewRequest(http.MethodGet, path, nil))
	if response.Code != status || response.Header().Get("Content-Type") != "application/json" {
		t.Fatalf("GET %s = %d %q, want JSON with status %d", path, response.Code, response.Body.String(), status)
	}
	return strings.TrimSpace(response.Body.String())
}

func TestAirportAndDiversionContractsShareCatalog(t *testing.T) {
	var feeds []string
	client := fixtureClient(func(r *http.Request) (*http.Response, error) {
		feeds = append(feeds, r.URL.Path)
		switch r.URL.Path {
		case "/airports.csv":
			return csvResponse(http.StatusOK, airportCSV)
		case "/runways.csv":
			return csvResponse(http.StatusOK, runwayCSV)
		default:
			t.Fatalf("unexpected upstream path %s", r.URL.Path)
			return nil, nil
		}
	})
	mux := http.NewServeMux()
	RegisterRoutes(mux, client)
	if got := get(t, mux, "/airport?icao=wiii", http.StatusOK); got != `[{"icaoId":"WIII","lat":-6.126,"lon":106.656}]` {
		t.Fatalf("official ICAO match = %s", got)
	}
	if got := get(t, mux, "/airport?icao=Q123", http.StatusOK); got != `[{"icaoId":"Q123","lat":1,"lon":2}]` {
		t.Fatalf("ident fallback = %s", got)
	}
	for _, code := range []string{"MISSING", "NONE", "ZZ11"} {
		if got := get(t, mux, "/airport?icao="+code, http.StatusOK); got != "[]" {
			t.Fatalf("unknown airport %s = %s", code, got)
		}
	}
	if !slices.Equal(feeds, []string{"/airports.csv"}) {
		t.Fatalf("coordinate lookups fetched %v", feeds)
	}
	body := get(t, mux, "/diversion?lat=-6.126&lon=106.656&radius=6", http.StatusOK)
	want := `[{"icao":"WIII","name":"Jakarta, Soekarno-Hatta","lat":-6.126,"lon":106.656,"elevationFt":34,"type":"large_airport","runways":[{"ident":"07L/25R","lengthFt":12008,"widthFt":197,"surface":"concrete","lighted":true,"closed":false},{"ident":"25","lengthFt":null,"widthFt":null,"surface":"grass","lighted":false,"closed":true}]},{"icao":"WIRR","name":"Fallback airport","lat":-6.11,"lon":106.72,"elevationFt":null,"type":"medium_airport","runways":[]}]`
	if body != want {
		t.Fatalf("diversion candidates = %s, want %s", body, want)
	}
	if got := get(t, mux, "/diversion?lat=0&lon=0", http.StatusOK); got != "[]" {
		t.Fatalf("empty diversion result = %s", got)
	}
	for _, query := range []string{"lon=0", "lat=91&lon=0", "lat=0&lon=181", "lat=NaN&lon=0", "lat=0&lon=0&radius=", "lat=0&lon=0&radius=0", "lat=0&lon=0&radius=601"} {
		if got := get(t, mux, "/diversion?"+query, http.StatusBadRequest); got != `{"error":"Invalid position or radius."}` {
			t.Fatalf("invalid diversion query %s = %s", query, got)
		}
	}
	if !slices.Equal(feeds, []string{"/airports.csv", "/runways.csv"}) {
		t.Fatalf("lookup and diversion fetched %v", feeds)
	}
}

func TestDiversionCapsNearestAndCrossesAntimeridian(t *testing.T) {
	var rows strings.Builder
	rows.WriteString(airportHeader)
	for i := 44; i >= 0; i-- {
		fmt.Fprintf(&rows, "%d,AAAA,AAAA,large_airport,Airport %d,0,%f,\n", i+1, i, -179.999+float64(i)*0.01)
	}
	client := fixtureClient(func(r *http.Request) (*http.Response, error) {
		if r.URL.Path == "/airports.csv" {
			return csvResponse(http.StatusOK, rows.String())
		}
		return csvResponse(http.StatusOK, runwayCSV)
	})
	mux := http.NewServeMux()
	RegisterRoutes(mux, client)
	body := get(t, mux, "/diversion?lat=0&lon=179.999&radius=300", http.StatusOK)
	var matches []candidate
	if err := json.Unmarshal([]byte(body), &matches); err != nil {
		t.Fatal(err)
	}
	if len(matches) != 40 || matches[0].Name != "Airport 0" || matches[39].Name != "Airport 39" {
		t.Fatalf("unexpected nearest 40 across antimeridian: %s", body)
	}
}

func TestCatalogKeepsLastSuccessfulDataAndRecovers(t *testing.T) {
	now := time.Unix(1700000000, 0)
	var airportCalls, runwayCalls int
	client := fixtureClient(func(r *http.Request) (*http.Response, error) {
		if r.URL.Path == "/airports.csv" {
			airportCalls++
			switch airportCalls {
			case 1:
				return csvResponse(http.StatusBadGateway, "")
			case 2:
				return csvResponse(http.StatusOK, airportCSV)
			case 3:
				return csvResponse(http.StatusOK, "ident,type\nWIII,large_airport\n")
			default:
				return csvResponse(http.StatusOK, strings.Replace(airportCSV, "-6.126,106.656", "-6.125,106.655", 1))
			}
		}
		runwayCalls++
		if runwayCalls == 1 {
			return csvResponse(http.StatusServiceUnavailable, "")
		}
		return csvResponse(http.StatusOK, runwayCSV)
	})
	catalog := &catalog{source: client, now: func() time.Time { return now }}
	mux := http.NewServeMux()
	mux.HandleFunc("GET /airport", catalog.lookup)
	mux.HandleFunc("GET /diversion", catalog.diversion)
	const lookup = "/airport?icao=WIII"
	const diversion = "/diversion?lat=-6.126&lon=106.656"
	const first = `[{"icaoId":"WIII","lat":-6.126,"lon":106.656}]`
	if got := get(t, mux, lookup, http.StatusServiceUnavailable); got != "[]" {
		t.Fatalf("cold lookup failure = %s", got)
	}
	now = now.Add(catalogRetry)
	if got := get(t, mux, lookup, http.StatusOK); got != first {
		t.Fatalf("recovered lookup = %s", got)
	}
	if got := get(t, mux, diversion, http.StatusServiceUnavailable); got != `{"error":"The airport catalogue is temporarily unavailable."}` {
		t.Fatalf("cold runway outage = %s", got)
	}
	get(t, mux, lookup, http.StatusOK)
	now = now.Add(catalogTTL)
	if got := get(t, mux, lookup, http.StatusOK); got != first {
		t.Fatalf("malformed refresh replaced valid data: %s", got)
	}
	get(t, mux, diversion, http.StatusOK)
	now = now.Add(catalogRetry)
	if got := get(t, mux, lookup, http.StatusOK); got != `[{"icaoId":"WIII","lat":-6.125,"lon":106.655}]` {
		t.Fatalf("post-outage lookup = %s", got)
	}
	if airportCalls != 4 || runwayCalls != 2 {
		t.Fatalf("upstream calls = %d airports, %d runways", airportCalls, runwayCalls)
	}
}
