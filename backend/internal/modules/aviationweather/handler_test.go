package aviationweather

import (
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"ijvefb/internal/kit/weather"
)

type fixtureTransport func(*http.Request) (*http.Response, error)

func (fixture fixtureTransport) RoundTrip(r *http.Request) (*http.Response, error) {
	return fixture(r)
}

func fixtureClient(transport fixtureTransport) weather.Client {
	return weather.Client{HTTP: &http.Client{Transport: transport}, BaseURL: "https://weather.test/api/data"}
}

func respond(status int, data string) (*http.Response, error) {
	return &http.Response{StatusCode: status, Body: io.NopCloser(strings.NewReader(data))}, nil
}

func checkGET(t *testing.T, handler http.Handler, route string, status int, body string) {
	t.Helper()
	result := httptest.NewRecorder()
	handler.ServeHTTP(result, httptest.NewRequest(http.MethodGet, route, nil))
	if result.Code != status || result.Body.String() != body || result.Header().Get("Content-Type") != "application/json" {
		t.Errorf("GET %s = %d %q (%s), want %d %q (application/json)", route, result.Code, result.Body.String(), result.Header().Get("Content-Type"), status, body)
	}
}

func TestReportEndpointsPreserveJSONAndRejectInvalidICAO(t *testing.T) {
	const metar = `[{"icaoId":"WIII","rawOb":"WIII 040200Z","temp":26,"extra":true}]`
	calls := 0
	client := fixtureClient(func(r *http.Request) (*http.Response, error) {
		calls++
		switch r.URL.RequestURI() {
		case "/api/data/metar?format=json&ids=WIII":
			return respond(http.StatusOK, metar)
		case "/api/data/taf?format=json&ids=WIII":
			return respond(http.StatusNoContent, "")
		case "/api/data/taf?format=json&ids=WSSS":
			return respond(http.StatusOK, `{"message":"Not a report array"}`)
		case "/api/data/metar?format=json&ids=WSSS":
			return respond(http.StatusBadGateway, "")
		default:
			t.Fatalf("unexpected upstream request %s", r.URL)
			return nil, nil
		}
	})
	handler := NewHandler(client)
	checkGET(t, handler, "/metar?icao=wiii", http.StatusOK, metar)
	checkGET(t, handler, "/taf?icao=WIII", http.StatusOK, "[]")
	checkGET(t, handler, "/taf?icao=WSSS", http.StatusServiceUnavailable, "[]")
	checkGET(t, handler, "/metar?icao=WSSS", http.StatusServiceUnavailable, "[]")
	checkGET(t, handler, "/metar", http.StatusOK, "[]")
	checkGET(t, handler, "/metar?icao=WIII,WSSS", http.StatusOK, "[]")
	if calls != 4 {
		t.Fatalf("expected four upstream requests; got %d", calls)
	}
}

func TestSIGMETsColdFailureStaleAndRecovery(t *testing.T) {
	const first = `[{"firId":"WIIF","coords":[{"lat":-6.12,"lon":106.65}]}]`
	const latest = `[{"firId":"WIIF","rawSigmet":"NEW"}]`
	calls := 0
	client := fixtureClient(func(r *http.Request) (*http.Response, error) {
		if r.URL.RequestURI() != "/api/data/isigmet?format=json" {
			t.Fatalf("unexpected SIGMET upstream request %s", r.URL)
		}
		calls++
		switch calls {
		case 1:
			return respond(http.StatusServiceUnavailable, "")
		case 2:
			return respond(http.StatusOK, first)
		case 3:
			return respond(http.StatusOK, `[{"malformed":`)
		case 4:
			return respond(http.StatusOK, latest)
		default:
			return respond(http.StatusNoContent, "")
		}
	})
	now := time.Unix(1700000000, 0)
	handler := newHandler(client, func() time.Time { return now })
	checkGET(t, handler, "/sigmets", http.StatusServiceUnavailable, "[]")
	checkGET(t, handler, "/sigmets", http.StatusServiceUnavailable, "[]")
	now = now.Add(sigmetFailureTTL)
	checkGET(t, handler, "/sigmets", http.StatusOK, first)
	now = now.Add(sigmetTTL - time.Second)
	checkGET(t, handler, "/sigmets", http.StatusOK, first)
	now = now.Add(time.Second)
	checkGET(t, handler, "/sigmets", http.StatusOK, first)
	checkGET(t, handler, "/sigmets", http.StatusOK, first)
	now = now.Add(sigmetFailureTTL)
	checkGET(t, handler, "/sigmets", http.StatusOK, latest)
	now = now.Add(sigmetTTL)
	checkGET(t, handler, "/sigmets", http.StatusOK, "[]")
	if calls != 5 {
		t.Fatalf("expected five upstream refreshes; got %d", calls)
	}
}

func TestConcurrentSIGMETReadsShareOneUpstreamFetch(t *testing.T) {
	var calls atomic.Int32
	client := fixtureClient(func(*http.Request) (*http.Response, error) {
		calls.Add(1)
		return respond(http.StatusOK, `[{"firId":"WIIF"}]`)
	})
	handler := NewHandler(client)
	var readers sync.WaitGroup
	for range 16 {
		readers.Go(func() { checkGET(t, handler, "/sigmets", http.StatusOK, `[{"firId":"WIIF"}]`) })
	}
	readers.Wait()
	if got := calls.Load(); got != 1 {
		t.Fatalf("expected one upstream fetch for concurrent readers; got %d", got)
	}
}
