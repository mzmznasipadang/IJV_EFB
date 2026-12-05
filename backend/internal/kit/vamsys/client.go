// Package vamsys calls the vAMSYS OAuth and pilot APIs.
package vamsys

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log"
	"net/http"
	"net/url"
	"strconv"
	"strings"
)

const BaseURL = "https://vamsys.io"

var (
	// ErrUnavailable: network error, 5xx or 429. Worth retrying later.
	ErrUnavailable = errors.New("vAMSYS is unavailable")
	// ErrRejected: any other refusal or an unusable response.
	ErrRejected = errors.New("vAMSYS rejected the request")
)

type Client struct {
	HTTP    *http.Client
	BaseURL string
}

// ExchangeCode trades an authorization code (PKCE) for a pilot access token.
func (client Client) ExchangeCode(ctx context.Context, clientID, redirectURI, code, verifier string) (string, error) {
	return client.token(ctx, url.Values{
		"grant_type":    {"authorization_code"},
		"client_id":     {clientID},
		"redirect_uri":  {redirectURI},
		"code":          {code},
		"code_verifier": {verifier},
	})
}

// OperationsToken gets an ops:read client-credentials token.
func (client Client) OperationsToken(ctx context.Context, clientID, secret string) (string, error) {
	return client.token(ctx, url.Values{
		"grant_type":    {"client_credentials"},
		"client_id":     {clientID},
		"client_secret": {secret},
		"scope":         {"ops:read"},
	})
}

// PilotUser returns the signed-in user's "data" object.
func (client Client) PilotUser(ctx context.Context, token string) (map[string]json.RawMessage, error) {
	return client.data(ctx, token, "/api/v3/pilot/user")
}

// OperationsPilot returns a pilot's Operations profile "data" object.
func (client Client) OperationsPilot(ctx context.Context, token string, pilotID int64) (map[string]json.RawMessage, error) {
	return client.data(ctx, token, "/api/v3/operations/pilots/"+strconv.FormatInt(pilotID, 10))
}

func (client Client) token(ctx context.Context, form url.Values) (string, error) {
	request, err := http.NewRequestWithContext(ctx, http.MethodPost, client.BaseURL+"/oauth/token", strings.NewReader(form.Encode()))
	if err != nil {
		return "", err
	}
	request.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	reply, err := client.do(request)
	if err != nil {
		return "", err
	}
	var token string
	if json.Unmarshal(reply["access_token"], &token) != nil || token == "" {
		return "", ErrRejected
	}
	return token, nil
}

func (client Client) data(ctx context.Context, token, path string) (map[string]json.RawMessage, error) {
	reply, err := client.get(ctx, token, path)
	if err != nil {
		return nil, err
	}
	var data map[string]json.RawMessage
	if json.Unmarshal(reply["data"], &data) != nil || data == nil {
		return nil, ErrRejected
	}
	return data, nil
}

func (client Client) get(ctx context.Context, token, path string) (map[string]json.RawMessage, error) {
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, client.BaseURL+path, nil)
	if err != nil {
		return nil, err
	}
	request.Header.Set("Authorization", "Bearer "+token)
	return client.do(request)
}

func (client Client) do(request *http.Request) (map[string]json.RawMessage, error) {
	request.Header.Set("Accept", "application/json")
	target := request.URL.Redacted()
	response, err := client.HTTP.Do(request)
	if err != nil {
		log.Printf("vAMSYS request failed for %s: %v", target, err)
		return nil, ErrUnavailable
	}
	defer response.Body.Close()
	body, err := io.ReadAll(io.LimitReader(response.Body, 1<<20))
	if err != nil {
		log.Printf("vAMSYS request failed for %s: %v", target, err)
		return nil, ErrUnavailable
	}
	var reply map[string]json.RawMessage
	if response.StatusCode == http.StatusOK && json.Unmarshal(body, &reply) == nil && reply != nil {
		return reply, nil
	}
	log.Printf("vAMSYS request failed for %s (HTTP %d)", target, response.StatusCode)
	if response.StatusCode >= 500 || response.StatusCode == http.StatusTooManyRequests {
		return nil, ErrUnavailable
	}
	return nil, ErrRejected
}
