package hoppie

import (
	"bytes"
	"context"
	"io"
	"log"
	"net/http"
	"slices"
	"strings"
	"testing"
)

type fixtureTransport func(*http.Request) (*http.Response, error)

func (fixture fixtureTransport) RoundTrip(request *http.Request) (*http.Response, error) {
	return fixture(request)
}

func TestPollParsesReply(t *testing.T) {
	tests := []struct {
		name   string
		reply  string
		want   []Message
		logged bool
	}{
		{name: "ok", reply: "ok", want: []Message{}},
		{name: "one message", reply: "ok {ijv123 TELEX {WX WIII}}", want: []Message{{From: "IJV123", Type: "telex", Text: "WX WIII"}}},
		{
			name:  "two messages",
			reply: "ok {IJV1 telex {HELLO}} {IJV2 progress {IJV2/WIII/WSSS OUT/0100}}",
			want:  []Message{{From: "IJV1", Type: "telex", Text: "HELLO"}, {From: "IJV2", Type: "progress", Text: "IJV2/WIII/WSSS OUT/0100"}},
		},
		{name: "multi-line text", reply: "ok {IJV1 telex { LINE 1\nLINE 2 }}", want: []Message{{From: "IJV1", Type: "telex", Text: "LINE 1\nLINE 2"}}},
		{
			// the parser cannot read a text containing "}", so it is skipped (and logged) without losing the next message
			name:   "closing brace in text",
			reply:  "ok {IJV1 telex {TESTLOGON}X}} {IJV2 telex {HELLO}}",
			want:   []Message{{From: "IJV2", Type: "telex", Text: "HELLO"}},
			logged: true,
		},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			var logs bytes.Buffer
			defer log.SetOutput(log.Writer())
			log.SetOutput(&logs)
			client := Client{
				HTTP: &http.Client{Transport: fixtureTransport(func(request *http.Request) (*http.Response, error) {
					return &http.Response{StatusCode: http.StatusOK, Body: io.NopCloser(strings.NewReader(test.reply))}, nil
				})},
				URL:     "https://hoppie.test",
				Station: "IJVOPS",
				Logon:   "TESTLOGON",
			}
			got, err := client.Poll(context.Background())
			if err != nil {
				t.Fatal(err)
			}
			if !slices.Equal(got, test.want) {
				t.Fatalf("messages = %#v; want %#v", got, test.want)
			}
			if (logs.Len() > 0) != test.logged || strings.Contains(logs.String(), "TESTLOGON") {
				t.Fatalf("log = %q; want logged=%v without logon", logs.String(), test.logged)
			}
		})
	}
}
