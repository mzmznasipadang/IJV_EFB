package acarslog

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strconv"
	"sync"
	"testing"
)

func TestAppendSerializesWritersAndKeepsNewest50(t *testing.T) {
	log := JSONLog{Dir: t.TempDir()}
	for index := range 50 {
		if err := log.Append("IJV123", Entry{Time: int64(index), Dir: "up", Type: "telex", Text: "old"}); err != nil {
			t.Fatal(err)
		}
	}
	var writers sync.WaitGroup
	for index := range 10 {
		writers.Go(func() {
			if err := log.Append("IJV123", Entry{Dir: "down", Type: "progress", Text: strconv.Itoa(index)}); err != nil {
				t.Error(err)
			}
		})
	}
	writers.Wait()
	data, err := os.ReadFile(filepath.Join(log.Dir, "IJV123.json"))
	if err != nil {
		t.Fatal(err)
	}
	var entries []Entry
	if err := json.Unmarshal(data, &entries); err != nil {
		t.Fatal(err)
	}
	if len(entries) != 50 || entries[0].Time != 10 {
		t.Fatalf("entries did not retain the newest 50: %+v", entries)
	}
	seen := make(map[string]bool)
	for _, entry := range entries[40:] {
		seen[entry.Text] = true
	}
	if len(seen) != 10 || seen["old"] {
		t.Fatalf("missing concurrent writes: %v", seen)
	}
}

func TestAppendRecoversTruncatedLegacyLog(t *testing.T) {
	log := JSONLog{Dir: t.TempDir()}
	path := filepath.Join(log.Dir, "IJV123.json")
	const damaged = "[invalid"
	if err := os.WriteFile(path, []byte(damaged), 0o644); err != nil {
		t.Fatal(err)
	}
	entry := Entry{Time: 1600000000, Dir: "down", Type: "telex", Text: "WX WIII"}
	if err := log.Append("IJV123", entry); err != nil {
		t.Fatal(err)
	}
	data, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	var entries []Entry
	if err := json.Unmarshal(data, &entries); err != nil || len(entries) != 1 || entries[0] != entry {
		t.Fatalf("log did not recover: %s (%v)", data, err)
	}
}

func TestInboxKeepsMoreThanCallsignHistory(t *testing.T) {
	log := JSONLog{Dir: t.TempDir()}
	for index := range 60 {
		if err := log.AppendInbox(InboxMessage{Time: int64(index), From: "IJV123", Text: "spam"}); err != nil {
			t.Fatal(err)
		}
		if err := log.Append("IJV123", Entry{Time: int64(index), Dir: "up", Type: "telex", Text: "x"}); err != nil {
			t.Fatal(err)
		}
	}
	for name, want := range map[string]int{".inbox.json": 60, "IJV123.json": 50} {
		data, err := os.ReadFile(filepath.Join(log.Dir, name))
		if err != nil {
			t.Fatal(err)
		}
		var entries []json.RawMessage
		if err := json.Unmarshal(data, &entries); err != nil || len(entries) != want {
			t.Fatalf("%s kept %d entries, want %d (%v)", name, len(entries), want, err)
		}
	}
}

func TestReadersReturnEmptyArrayForMissingLogs(t *testing.T) {
	log := JSONLog{Dir: t.TempDir()}
	for name, read := range map[string]func() ([]byte, error){
		"history": func() ([]byte, error) { return log.History("IJV123") },
		"invalid": func() ([]byte, error) { return log.History("../X") },
		"inbox":   log.Inbox,
	} {
		if data, err := read(); err != nil || string(data) != "[]" {
			t.Fatalf("%s = %q, %v; want []", name, data, err)
		}
	}
	if err := log.Append("IJV123", Entry{Time: 1, Dir: "up", Type: "telex", Text: "HI"}); err != nil {
		t.Fatal(err)
	}
	if data, err := log.History("IJV123"); err != nil || string(data) != `[{"time":1,"dir":"up","type":"telex","text":"HI"}]` {
		t.Fatalf("history = %q, %v", data, err)
	}
}
