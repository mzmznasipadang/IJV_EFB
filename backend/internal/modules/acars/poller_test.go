package acars

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"ijvefb/internal/kit/acarslog"
	"ijvefb/internal/kit/hoppie"
	"ijvefb/internal/kit/weather"
)

type fixtureTransport func(*http.Request) (*http.Response, error)

func (fixture fixtureTransport) RoundTrip(request *http.Request) (*http.Response, error) {
	return fixture(request)
}

func TestPollOnceReportsHoppieRejectionWithoutLogon(t *testing.T) {
	client := &http.Client{Transport: fixtureTransport(func(request *http.Request) (*http.Response, error) {
		request.Body.Close()
		return &http.Response{
			StatusCode: http.StatusOK,
			Body:       io.NopCloser(strings.NewReader("error {callsign already in use} echoed TESTLOGON")),
		}, nil
	})}
	poller := Poller{Hoppie: hoppie.Client{HTTP: client, URL: "https://hoppie.test", Station: "IJVOPS", Logon: "TESTLOGON"}}
	err := poller.PollOnce(context.Background())
	if err == nil || !strings.Contains(err.Error(), "callsign already in use") || strings.Contains(err.Error(), "TESTLOGON") {
		t.Fatalf("unexpected rejection detail: %v", err)
	}
}

func TestPollOnceRepliesToWeatherAndPreservesPHPLog(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "IJV123.json")
	if err := os.WriteFile(path, []byte(`[{"time":1600000000,"dir":"up","type":"telex","text":"FROM PHP"}]`), 0o644); err != nil {
		t.Fatal(err)
	}
	var telexes []string
	httpClient := &http.Client{Transport: fixtureTransport(func(request *http.Request) (*http.Response, error) {
		status := http.StatusOK
		body := "ok"
		switch request.URL.Host {
		case "hoppie.test":
			if request.Method != http.MethodPost {
				t.Fatalf("Hoppie method = %s", request.Method)
			}
			defer request.Body.Close()
			if err := request.ParseForm(); err != nil {
				t.Fatal(err)
			}
			form := request.PostForm
			if form.Get("logon") != "fixture" || form.Get("from") != "IJVOPS" {
				t.Fatalf("unexpected Hoppie credentials or station in %v", form)
			}
			switch form.Get("type") {
			case "poll":
				if form.Get("to") != "SERVER" || form.Get("packet") != "" {
					t.Fatalf("unexpected poll request %v", form)
				}
				body = "ok {ijv123 progress {WIII/WSSS OUT/0512}} {ijv123 TELEX {wx wiii wsss}} {IJV123 telex {HELLO}} {n123-ab telex {WX WII}}"
			case "telex":
				if form.Get("to") != "IJV123" {
					t.Fatalf("telex recipient = %s", form.Get("to"))
				}
				telexes = append(telexes, form.Get("packet"))
			default:
				t.Fatalf("unexpected Hoppie request %v", form)
			}
		case "weather.test":
			switch request.URL.RequestURI() {
			case "/api/data/metar?format=raw&ids=WIII":
				body = "METAR WIII 051200Z\n"
			case "/api/data/taf?format=raw&ids=WIII":
				body = "TAF WIII 051100Z\n"
			case "/api/data/metar?format=raw&ids=WSSS", "/api/data/taf?format=raw&ids=WSSS":
				status, body = http.StatusNoContent, ""
			default:
				t.Fatalf("unexpected weather request %s", request.URL)
			}
		default:
			t.Fatalf("unexpected request to %s", request.URL)
		}
		return &http.Response{StatusCode: status, Body: io.NopCloser(strings.NewReader(body))}, nil
	})}
	poller := Poller{
		Hoppie:       hoppie.Client{HTTP: httpClient, URL: "https://hoppie.test", Station: "IJVOPS", Logon: "fixture"},
		Weather:      weather.Client{HTTP: httpClient, BaseURL: "https://weather.test/api/data"},
		Log:          acarslog.JSONLog{Dir: dir},
		InboxEnabled: true,
	}
	if err := poller.PollOnce(context.Background()); err != nil {
		t.Fatal(err)
	}
	wantTelexes := []string{
		"METAR WIII 051200Z TAF WIII 051100Z NO WX AVBL FOR WSSS",
	}
	if !slices.Equal(telexes, wantTelexes) {
		t.Fatalf("telexes = %q, want %q", telexes, wantTelexes)
	}
	data, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	var entries []acarslog.Entry
	if err := json.Unmarshal(data, &entries); err != nil {
		t.Fatal(err)
	}
	var got []string
	for _, entry := range entries {
		if entry.Time <= 0 {
			t.Errorf("missing Unix timestamp in %+v", entry)
		}
		got = append(got, fmt.Sprintf("%s %s %s", entry.Dir, entry.Type, entry.Text))
	}
	want := []string{
		"up telex FROM PHP",
		"down progress WIII/WSSS OUT/0512",
		"down telex wx wiii wsss",
		"up telex " + wantTelexes[0],
	}
	if !slices.Equal(got, want) {
		t.Fatalf("log = %q, want %q", got, want)
	}
	if entries[0].Time != 1600000000 {
		t.Fatalf("original PHP timestamp = %d", entries[0].Time)
	}

	inboxData, err := os.ReadFile(filepath.Join(dir, ".inbox.json"))
	if err != nil {
		t.Fatal(err)
	}
	var inbox []acarslog.InboxMessage
	if err := json.Unmarshal(inboxData, &inbox); err != nil {
		t.Fatal(err)
	}
	wantInbox := []string{"IJV123: HELLO", "N123-AB: WX WII"}
	got = got[:0]
	for _, message := range inbox {
		if message.Time <= 0 {
			t.Errorf("missing Unix timestamp in %+v", message)
		}
		if message.Network != "ivao" {
			t.Errorf("inbox network = %q, want ivao", message.Network)
		}
		got = append(got, message.From+": "+message.Text)
	}
	if !slices.Equal(got, wantInbox) {
		t.Fatalf("inbox = %q, want %q", got, wantInbox)
	}
}

func TestPollOnceKeepsExistingTelexRoutingWhenInboxDisabled(t *testing.T) {
	dir := t.TempDir()
	var sent []string
	client := &http.Client{Transport: fixtureTransport(func(request *http.Request) (*http.Response, error) {
		defer request.Body.Close()
		if err := request.ParseForm(); err != nil {
			return nil, err
		}
		body := "ok"
		switch request.PostForm.Get("type") {
		case "poll":
			body = "ok {IJV123 telex {HELLO}}"
		case "telex":
			sent = append(sent, request.PostForm.Get("packet"))
		default:
			t.Fatalf("unexpected request: %v", request.PostForm)
		}
		return &http.Response{StatusCode: http.StatusOK, Body: io.NopCloser(strings.NewReader(body))}, nil
	})}
	poller := Poller{
		Hoppie: hoppie.Client{HTTP: client, URL: "https://hoppie.test", Station: "IJVOPS", Logon: "fixture"},
		Log:    acarslog.JSONLog{Dir: dir},
	}
	if err := poller.PollOnce(context.Background()); err != nil {
		t.Fatal(err)
	}
	wantReply := `IJV OPS: MSG RCVD. SEND "WX WIII" FOR METAR/TAF (UP TO 3 STATIONS).`
	if !slices.Equal(sent, []string{wantReply}) {
		t.Fatalf("telexes = %q, want %q", sent, wantReply)
	}
	data, err := os.ReadFile(filepath.Join(dir, "IJV123.json"))
	if err != nil {
		t.Fatal(err)
	}
	var entries []acarslog.Entry
	if err := json.Unmarshal(data, &entries); err != nil {
		t.Fatal(err)
	}
	if len(entries) != 2 || entries[0].Dir != "down" || entries[0].Text != "HELLO" ||
		entries[1].Dir != "up" || entries[1].Text != wantReply {
		t.Fatalf("unexpected callsign history: %+v", entries)
	}
	if _, err := os.Stat(filepath.Join(dir, ".inbox.json")); !os.IsNotExist(err) {
		t.Fatalf("disabled inbox unexpectedly written: %v", err)
	}
}

func TestPollOnceIgnoresOwnStation(t *testing.T) {
	dir := t.TempDir()
	client := &http.Client{Transport: fixtureTransport(func(request *http.Request) (*http.Response, error) {
		defer request.Body.Close()
		if err := request.ParseForm(); err != nil {
			return nil, err
		}
		if request.PostForm.Get("type") != "poll" {
			t.Fatalf("unexpected request: %v", request.PostForm)
		}
		return &http.Response{StatusCode: http.StatusOK, Body: io.NopCloser(strings.NewReader("ok {ijvops telex {HELLO}}"))}, nil
	})}
	poller := Poller{
		Hoppie:       hoppie.Client{HTTP: client, URL: "https://hoppie.test", Station: "IJVOPS", Logon: "fixture"},
		Log:          acarslog.JSONLog{Dir: dir},
		InboxEnabled: true,
	}
	if err := poller.PollOnce(context.Background()); err != nil {
		t.Fatal(err)
	}
	if files, err := os.ReadDir(dir); err != nil || len(files) != 0 {
		t.Fatalf("log dir = %v, %v; want empty", files, err)
	}
}

// pollWeatherTelex runs one poll for a single IJV123 telex against fixed raw weather bodies keyed by request URI.
func pollWeatherTelex(t *testing.T, text string, weatherBodies map[string]string) []string {
	t.Helper()
	var sent []string
	client := &http.Client{Transport: fixtureTransport(func(request *http.Request) (*http.Response, error) {
		body := "ok"
		if request.URL.Host == "weather.test" {
			var ok bool
			if body, ok = weatherBodies[request.URL.RequestURI()]; !ok {
				t.Fatalf("unexpected weather request %s", request.URL)
			}
			return &http.Response{StatusCode: http.StatusOK, Body: io.NopCloser(strings.NewReader(body))}, nil
		}
		defer request.Body.Close()
		if err := request.ParseForm(); err != nil {
			return nil, err
		}
		switch request.PostForm.Get("type") {
		case "poll":
			body = "ok {IJV123 telex {" + text + "}}"
		case "telex":
			sent = append(sent, request.PostForm.Get("packet"))
		default:
			t.Fatalf("unexpected request: %v", request.PostForm)
		}
		return &http.Response{StatusCode: http.StatusOK, Body: io.NopCloser(strings.NewReader(body))}, nil
	})}
	poller := Poller{
		Hoppie:  hoppie.Client{HTTP: client, URL: "https://hoppie.test", Station: "IJVOPS", Logon: "fixture"},
		Weather: weather.Client{HTTP: client, BaseURL: "https://weather.test/api/data"},
		Log:     acarslog.JSONLog{Dir: t.TempDir()},
	}
	if err := poller.PollOnce(context.Background()); err != nil {
		t.Fatal(err)
	}
	return sent
}

func TestPollOnceMetarKeywordOmitsTAF(t *testing.T) {
	sent := pollWeatherTelex(t, "METAR WIII", map[string]string{
		"/api/data/metar?format=raw&ids=WIII": "METAR WIII 051200Z\n",
		"/api/data/taf?format=raw&ids=WIII":   "TAF WIII 051100Z\n",
	})
	if want := []string{"METAR WIII 051200Z"}; !slices.Equal(sent, want) {
		t.Fatalf("telexes = %q, want %q", sent, want)
	}
}

func TestPollOnceDropsWholeReportsPastTelexLimit(t *testing.T) {
	reports := map[string]string{}
	var want []string
	for _, airport := range []string{"KJFK", "KLGA", "KEWR"} {
		report := "METAR " + airport + strings.Repeat(" RMK", 150)
		reports["/api/data/metar?format=raw&ids="+airport] = report
		want = append(want, report)
	}
	sent := pollWeatherTelex(t, "METAR KJFK KLGA KEWR", reports)
	if len(sent) != 1 {
		t.Fatalf("telexes = %q, want one", sent)
	}
	reply := sent[0]
	if len(reply) > 1500 {
		t.Fatalf("reply length = %d, want <= 1500", len(reply))
	}
	if wantReply := want[0] + " " + want[1] + " TRUNC"; reply != wantReply {
		t.Fatalf("reply = %q, want the first two whole reports and TRUNC", reply)
	}
}
