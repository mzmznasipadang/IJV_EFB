package ourairports

import (
	"context"
	"encoding/csv"
	"fmt"
	"io"
	"net/http"
	"slices"
)

const BaseURL = "https://davidmegginson.github.io/ourairports-data"

type Client struct {
	HTTP    *http.Client
	BaseURL string
}

// Read projects each CSV row to the requested column order. The visitor must not retain the row slice.
func (client Client) Read(ctx context.Context, name string, columns []string, visit func([]string)) error {
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, client.BaseURL+"/"+name+".csv", nil)
	if err != nil {
		return err
	}
	request.Header.Set("User-Agent", "WebEFBFlightDeck/2.0")
	response, err := client.HTTP.Do(request)
	if err != nil {
		return err
	}
	defer response.Body.Close()
	if response.StatusCode != http.StatusOK {
		return fmt.Errorf("OurAirports %s: HTTP %d", name, response.StatusCode)
	}

	const limit = 64 << 20
	body := &io.LimitedReader{R: response.Body, N: limit + 1}
	reader := csv.NewReader(body)
	reader.ReuseRecord = true
	header, err := reader.Read()
	if err != nil {
		return err
	}
	indices := make([]int, len(columns))
	for i, column := range columns {
		indices[i] = slices.Index(header, column)
		if indices[i] < 0 {
			return fmt.Errorf("OurAirports %s: missing %s column", name, column)
		}
	}
	values := make([]string, len(columns))
	var hasRows bool
	for {
		row, err := reader.Read()
		if err == io.EOF {
			break
		}
		if err != nil {
			return err
		}
		hasRows = true
		for i, index := range indices {
			values[i] = row[index]
		}
		visit(values)
	}
	if body.N == 0 {
		return fmt.Errorf("OurAirports %s: response exceeds %d bytes", name, limit)
	}
	if !hasRows {
		return fmt.Errorf("OurAirports %s: no rows", name)
	}
	return nil
}
