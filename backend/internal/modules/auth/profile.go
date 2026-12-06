package auth

import (
	"encoding/json"
	"log"
	"net/http"
)

// UpdateProfile serves POST /ops/index.php?profile=1: it changes the pilot's SimBrief ID and ACARS preference.
func (module *Module) UpdateProfile(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		w.Header().Set("Allow", http.MethodPost)
		w.WriteHeader(http.StatusMethodNotAllowed)
		return
	}
	var in struct {
		SimbriefID *string `json:"simbrief_id"`
		AcarsPref  *string `json:"acars_pref"`
	}
	decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4<<10))
	decoder.DisallowUnknownFields()
	if decoder.Decode(&in) != nil ||
		in.SimbriefID != nil && *in.SimbriefID != "" && !simbriefPattern.MatchString(*in.SimbriefID) ||
		in.AcarsPref != nil && *in.AcarsPref != "hoppie" && *in.AcarsPref != "none" {
		http.Error(w, "Invalid profile.", http.StatusBadRequest)
		return
	}
	var out Session
	err := auth(r).Update(func(s *Session) error {
		if in.SimbriefID != nil {
			s.SimbriefID = *in.SimbriefID
		}
		if in.AcarsPref != nil {
			s.AcarsPref = *in.AcarsPref
		}
		out = *s
		return nil
	})
	if err != nil {
		log.Printf("update profile: %v", err)
		http.Error(w, "Could not save the profile.", http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	_ = json.NewEncoder(w).Encode(map[string]any{"simbriefId": out.SimbriefID, "acars": out.AcarsPref == "hoppie"})
}

func auth(r *http.Request) Pilot { return FromContext(r.Context()) }
