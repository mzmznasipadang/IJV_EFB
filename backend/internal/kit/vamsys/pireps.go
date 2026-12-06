package vamsys

import (
	"context"
	"encoding/json"
	"io"
	"log"
	"net/http"
	"strconv"
)

type PirepSummary struct {
	ID            int64  `json:"id"`
	Callsign      string `json:"callsign"`
	FlightNumber  string `json:"flight_number"`
	DepartureTime string `json:"departure_time"`
}

type PirepPosition struct {
	Altitude    int    `json:"altitude"`
	Groundspeed int    `json:"groundspeed"`
	CreatedAt   string `json:"created_at"`
}

// PilotPirepsPage returns the pilot's 25 most recent PIREPs, newest first.
func (client Client) PilotPirepsPage(ctx context.Context, token string) ([]PirepSummary, error) {
	_, items, err := client.list(ctx, token, "/api/v3/pilot/pireps?page%5Bsize%5D=25&sort=-departure_time")
	if err != nil {
		return nil, err
	}
	pireps := make([]PirepSummary, 0, len(items))
	for _, item := range items {
		var pirep PirepSummary
		if json.Unmarshal(item, &pirep) != nil || pirep.ID <= 0 {
			return nil, ErrRejected
		}
		pireps = append(pireps, pirep)
	}
	return pireps, nil
}

// PirepPositions returns a PIREP's position reports, oldest first. The endpoint replies with a bare
// array; a {"data":[...]} envelope is tolerated.
func (client Client) PirepPositions(ctx context.Context, token string, id int64) ([]PirepPosition, error) {
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, client.BaseURL+"/api/v3/pilot/pireps/"+strconv.FormatInt(id, 10)+"/positions", nil)
	if err != nil {
		return nil, err
	}
	request.Header.Set("Authorization", "Bearer "+token)
	request.Header.Set("Accept", "application/json")
	response, err := client.HTTP.Do(request)
	if err != nil {
		log.Printf("vAMSYS positions request failed: %v", err)
		return nil, ErrUnavailable
	}
	defer response.Body.Close()
	body, err := io.ReadAll(io.LimitReader(response.Body, 16<<20))
	if err != nil {
		return nil, ErrUnavailable
	}
	switch {
	case response.StatusCode >= 500 || response.StatusCode == http.StatusTooManyRequests:
		return nil, ErrUnavailable
	case response.StatusCode == http.StatusNotFound:
		return nil, ErrNotFound
	case response.StatusCode == http.StatusUnauthorized || response.StatusCode == http.StatusForbidden:
		return nil, ErrUnauthorized
	case response.StatusCode != http.StatusOK:
		return nil, ErrRejected
	}
	positions := []PirepPosition{}
	if json.Unmarshal(body, &positions) != nil {
		var envelope struct {
			Data []PirepPosition `json:"data"`
		}
		if json.Unmarshal(body, &envelope) != nil || envelope.Data == nil {
			return nil, ErrRejected
		}
		positions = envelope.Data
	}
	return positions, nil
}
