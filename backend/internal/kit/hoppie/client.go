package hoppie

import (
	"context"
	"fmt"
	"io"
	"log"
	"net/http"
	"net/url"
	"regexp"
	"strings"
)

const Endpoint = "https://www.hoppie.nl/acars/system/connect.html"

var messagePattern = regexp.MustCompile(`\{(\S+) (\S+) \{([^}]*)\}\}`)

type Client struct {
	HTTP    *http.Client
	URL     string
	Station string
	Logon   string
}

type Message struct {
	From string
	Type string
	Text string
}

func (client Client) Poll(ctx context.Context) ([]Message, error) {
	reply, err := client.request(ctx, "poll", "SERVER", "")
	if err != nil {
		return nil, err
	}
	matches := messagePattern.FindAllStringSubmatch(reply, -1)
	messages := make([]Message, 0, len(matches))
	for _, match := range matches {
		messages = append(messages, Message{
			From: strings.ToUpper(match[1]),
			Type: strings.ToLower(match[2]),
			Text: strings.TrimSpace(match[3]),
		})
	}
	// a text containing "}" fails the pattern, and Hoppie has already dequeued it
	if !strings.EqualFold(reply, "ok") && (len(messages) == 0 || len(messages) < topLevelGroups(reply)) {
		redacted := client.redact(reply)
		log.Printf("Hoppie poll reply not fully parsed (%d messages): %q", len(messages), redacted[:min(len(redacted), 500)])
	}
	return messages, nil
}

// topLevelGroups counts "{" opened at depth zero; a stray "}" is clamped so later groups still count.
func topLevelGroups(reply string) int {
	groups, depth := 0, 0
	for _, char := range reply {
		switch char {
		case '{':
			if depth == 0 {
				groups++
			}
			depth++
		case '}':
			depth = max(depth-1, 0)
		}
	}
	return groups
}

func (client Client) redact(text string) string {
	if client.Logon == "" {
		return text
	}
	return strings.ReplaceAll(text, client.Logon, "[redacted]")
}

// RejectedError is Hoppie's own refusal, as opposed to a network or HTTP failure.
type RejectedError struct {
	Kind  string
	Reply string // trimmed, redacted and capped at 200 bytes
}

func (err *RejectedError) Error() string {
	return fmt.Sprintf("Hoppie rejected the %s request: %q", err.Kind, err.Reply)
}

func (client Client) Send(ctx context.Context, to, text string) error {
	_, err := client.request(ctx, "telex", to, text)
	return err
}

func (client Client) request(ctx context.Context, kind, to, packet string) (string, error) {
	form := url.Values{
		"logon":  {client.Logon},
		"from":   {client.Station},
		"to":     {to},
		"type":   {kind},
		"packet": {packet},
	}
	request, err := http.NewRequestWithContext(ctx, http.MethodPost, client.URL, strings.NewReader(form.Encode()))
	if err != nil {
		return "", err
	}
	request.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	request.Header.Set("User-Agent", "WebEFBFlightDeck/2.0")
	response, err := client.HTTP.Do(request)
	if err != nil {
		return "", err
	}
	defer response.Body.Close()
	if response.StatusCode != http.StatusOK {
		return "", fmt.Errorf("Hoppie HTTP status %d", response.StatusCode)
	}
	const maxReplyBytes = 1 << 20
	data, err := io.ReadAll(io.LimitReader(response.Body, maxReplyBytes+1))
	if err != nil {
		return "", err
	}
	if len(data) > maxReplyBytes {
		return "", fmt.Errorf("Hoppie response exceeds %d bytes", maxReplyBytes)
	}
	reply := strings.TrimSpace(string(data))
	if !strings.HasPrefix(strings.ToLower(reply), "ok") {
		reply = client.redact(reply)
		return "", &RejectedError{Kind: kind, Reply: reply[:min(len(reply), 200)]}
	}
	return reply, nil
}
