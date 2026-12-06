package airports

import (
	"context"
	"fmt"
	"math"
	"net/http"
	"strconv"
	"strings"
)

// runwayDetail is one OurAirports runway with metric size and true headings.
type runwayDetail struct {
	LE        string   `json:"le"`
	HE        string   `json:"he"`
	LengthM   *int     `json:"length_m"`
	WidthM    *int     `json:"width_m"`
	LEHeading *int     `json:"le_heading"`
	HEHeading *int     `json:"he_heading"`
	Surface   string   `json:"surface"`
	Closed    bool     `json:"closed"`
	LELat     *float64 `json:"le_lat"`
	LELon     *float64 `json:"le_lon"`
	HELat     *float64 `json:"he_lat"`
	HELon     *float64 `json:"he_lon"`
}

func (catalog *catalog) runwaysByAirport(w http.ResponseWriter, r *http.Request) {
	code := strings.ToUpper(r.URL.Query().Get("icao"))
	if !lookupCode.MatchString(code) {
		writeJSON(w, http.StatusOK, []runwayDetail{})
		return
	}
	data := catalog.details.Get(r.Context(), catalog.now, catalog.loadRunwayDetails)
	if data == nil {
		writeJSON(w, http.StatusServiceUnavailable, []runwayDetail{})
		return
	}
	list := (*data)[code]
	if list == nil {
		list = []runwayDetail{}
	}
	writeJSON(w, http.StatusOK, list)
}

func (catalog *catalog) loadRunwayDetails(ctx context.Context) (map[string][]runwayDetail, error) {
	data := make(map[string][]runwayDetail)
	columns := []string{
		"airport_ident", "length_ft", "width_ft", "surface", "closed",
		"le_ident", "le_latitude_deg", "le_longitude_deg", "le_heading_degT",
		"he_ident", "he_latitude_deg", "he_longitude_deg", "he_heading_degT",
	}
	err := catalog.source.Read(ctx, "runways", columns, func(row []string) {
		if !lookupCode.MatchString(row[0]) {
			return
		}
		item := runwayDetail{
			LE: row[5], HE: row[9], Surface: row[3], Closed: row[4] == "1",
			LengthM: feetToMetres(row[1]), WidthM: feetToMetres(row[2]),
			LELat: optionalFloat(row[6]), LELon: optionalFloat(row[7]),
			HELat: optionalFloat(row[10]), HELon: optionalFloat(row[11]),
		}
		le, he := optionalFloat(row[8]), optionalFloat(row[12])
		if le == nil && he == nil && item.LELat != nil && item.LELon != nil && item.HELat != nil && item.HELon != nil {
			b := bearing(*item.LELat, *item.LELon, *item.HELat, *item.HELon)
			le = &b
		}
		// One known end implies the other; opposite ends differ by 180 degrees.
		if le == nil && he != nil {
			v := *he + 180
			le = &v
		} else if he == nil && le != nil {
			v := *le + 180
			he = &v
		}
		item.LEHeading, item.HEHeading = roundHeading(le), roundHeading(he)
		data[row[0]] = append(data[row[0]], item)
	})
	if err == nil && len(data) == 0 {
		err = fmt.Errorf("OurAirports: no usable runways")
	}
	return data, err
}

func feetToMetres(text string) *int {
	feet, err := strconv.ParseFloat(strings.TrimSpace(text), 64)
	if err != nil || feet <= 0 {
		return nil
	}
	metres := int(math.Round(feet * 0.3048))
	return &metres
}

func optionalFloat(text string) *float64 {
	value, err := strconv.ParseFloat(strings.TrimSpace(text), 64)
	if err != nil || math.IsNaN(value) || math.IsInf(value, 0) {
		return nil
	}
	return &value
}

func roundHeading(degrees *float64) *int {
	if degrees == nil {
		return nil
	}
	value := int(math.Round(math.Mod(math.Mod(*degrees, 360)+360, 360))) % 360
	return &value
}

// bearing is the initial great-circle bearing in degrees from the first point to the second.
func bearing(lat1, lon1, lat2, lon2 float64) float64 {
	p1, p2, dl := lat1*radiansPerDegree, lat2*radiansPerDegree, (lon2-lon1)*radiansPerDegree
	y := math.Sin(dl) * math.Cos(p2)
	x := math.Cos(p1)*math.Sin(p2) - math.Sin(p1)*math.Cos(p2)*math.Cos(dl)
	return math.Mod(math.Atan2(y, x)/radiansPerDegree+360, 360)
}
