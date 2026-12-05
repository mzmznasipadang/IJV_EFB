package core

import (
	"encoding/json"
	"strings"
	"testing"
)

func TestTelexText(t *testing.T) {
	for _, bad := range []string{"", "  \n\t ", strings.Repeat("A", 1501), "A{B", "A}B", "CAFÉ", "A\x01B", "A\x7FB", "ſ", "\x00"} {
		if text, ok := TelexText(bad); ok {
			t.Errorf("TelexText(%q) = %q, want rejected", bad, text)
		}
	}
	for in, want := range map[string]string{
		"  hello   world ":        "HELLO WORLD",
		"line\none\t two":         "LINE ONE TWO",
		strings.Repeat("a", 1500): strings.Repeat("A", 1500),
		"QNH 1013/FL350 | ~OK":    "QNH 1013/FL350 | ~OK",
		"\x00ok\x00":              "OK",
	} {
		if got, ok := TelexText(in); !ok || got != want {
			t.Errorf("TelexText(%q) = %q, %v; want %q", in, got, ok, want)
		}
	}
}

func TestValidCallsign(t *testing.T) {
	for _, good := range []string{"IJV123", "ABC", "ABCDEFGH"} {
		if !ValidCallsign(good) {
			t.Errorf("ValidCallsign(%q) = false", good)
		}
	}
	for _, bad := range []string{"../x", "AB", "ABCDEFGHI", "ijv123", "IJV/12", "IJV1\n", ""} {
		if ValidCallsign(bad) {
			t.Errorf("ValidCallsign(%q) = true", bad)
		}
	}
}

func TestIsStation(t *testing.T) {
	if !IsStation("ijvops", "IJVOPS") || IsStation("IJV123", "IJVOPS") {
		t.Fatal("station match must be exact and case-insensitive")
	}
}

func TestInboxAllowed(t *testing.T) {
	const staff = `{"id":10,"user_id":20,"airline_id":30,"honorary_rank_id":5,"airline_ban":false,"platform_ban":false,` +
		`"permanent_remove":false,"frozen_date":null,"deleted_at":null}`
	profile := func(override map[string]string, drop string) map[string]json.RawMessage {
		var pilot map[string]json.RawMessage
		if err := json.Unmarshal([]byte(staff), &pilot); err != nil {
			t.Fatal(err)
		}
		for key, value := range override {
			pilot[key] = json.RawMessage(value)
		}
		delete(pilot, drop)
		return pilot
	}
	allowed := func(pilot map[string]json.RawMessage) bool { return InboxAllowed(pilot, 10, 20, 30, 5) }
	var spaced map[string]json.RawMessage
	if err := json.Unmarshal([]byte(`{ "id" : 10 , "user_id": 20,"airline_id":30,"honorary_rank_id":5,"airline_ban": false ,`+
		`"platform_ban":false,"permanent_remove":false,"frozen_date": null,"deleted_at":null }`), &spaced); err != nil {
		t.Fatal(err)
	}
	if !allowed(profile(nil, "")) || !allowed(spaced) {
		t.Fatal("staff profile denied")
	}
	denied := map[string]map[string]string{
		"wrong rank":            {"honorary_rank_id": "6"},
		"rank as string":        {"honorary_rank_id": `"5"`},
		"rank as float":         {"honorary_rank_id": "5.0"},
		"no rank":               {"honorary_rank_id": "null"},
		"other pilot":           {"id": "11"},
		"other user":            {"user_id": "21"},
		"other airline":         {"airline_id": "31"},
		"airline_ban true":      {"airline_ban": "true"},
		"airline_ban 0":         {"airline_ban": "0"},
		"airline_ban null":      {"airline_ban": "null"},
		"platform_ban true":     {"platform_ban": "true"},
		"platform_ban 0":        {"platform_ban": "0"},
		"permanent_remove true": {"permanent_remove": "true"},
		"frozen":                {"frozen_date": `"2026-01-01 00:00:00"`},
		"deleted":               {"deleted_at": `"2026-01-01 00:00:00"`},
	}
	for what, override := range denied {
		if allowed(profile(override, "")) {
			t.Errorf("staff gate allows %s", what)
		}
	}
	for _, key := range []string{"airline_ban", "platform_ban", "permanent_remove", "frozen_date", "deleted_at"} {
		if allowed(profile(nil, key)) {
			t.Errorf("staff gate allows missing %s", key)
		}
	}
}
