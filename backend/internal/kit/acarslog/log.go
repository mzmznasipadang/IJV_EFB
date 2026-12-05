package acarslog

import (
	"encoding/json"
	"errors"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"syscall"

	"ijvefb/internal/core"
)

// DefaultDir is the ACARS volume shared by the web service and the poller.
const DefaultDir = "/var/lib/ijv-acars"

const (
	maxEntries = 50
	// Ops staff replies must survive a burst of unsolicited telex to the station.
	maxInboxMessages = 500
)

type Entry struct {
	Time int64  `json:"time"`
	Dir  string `json:"dir"`
	Type string `json:"type"`
	Text string `json:"text"`
}

type InboxMessage struct {
	Time    int64  `json:"time"`
	From    string `json:"from"`
	Text    string `json:"text"`
	Network string `json:"network,omitempty"`
}

type JSONLog struct {
	Dir     string
	Network string
}

func (log JSONLog) Append(callsign string, entry Entry) error {
	if !core.ValidCallsign(callsign) {
		return nil
	}
	if log.Network == "vatsim" {
		if err := os.MkdirAll(filepath.Join(log.Dir, "vatsim"), 0o755); err != nil {
			return err
		}
	}
	return appendLog(log.path(callsign), entry, maxEntries)
}

func (log JSONLog) AppendInbox(message InboxMessage) error {
	return appendLog(log.inboxPath(), message, maxInboxMessages)
}

// History returns a callsign's raw JSON log; an invalid callsign reads as an empty log.
func (log JSONLog) History(callsign string) ([]byte, error) {
	if !core.ValidCallsign(callsign) {
		return []byte("[]"), nil
	}
	return readLog(log.path(callsign))
}

// Inbox returns the staff inbox as raw JSON.
func (log JSONLog) Inbox() ([]byte, error) {
	return readLog(log.inboxPath())
}

func (log JSONLog) path(callsign string) string {
	if log.Network == "vatsim" {
		return filepath.Join(log.Dir, "vatsim", callsign+".json")
	}
	return filepath.Join(log.Dir, callsign+".json")
}

// Keep staff telex outside the namespace served by the callsign history endpoint.
func (log JSONLog) inboxPath() string {
	return filepath.Join(log.Dir, ".inbox.json")
}

// readLog takes a shared lock so it never sees a writer's half-written log. A missing or empty log reads as [].
func readLog(path string) ([]byte, error) {
	file, err := os.Open(path)
	if errors.Is(err, fs.ErrNotExist) {
		return []byte("[]"), nil
	}
	if err != nil {
		return nil, err
	}
	defer file.Close()
	if err := syscall.Flock(int(file.Fd()), syscall.LOCK_SH); err != nil {
		return nil, err
	}
	data, err := io.ReadAll(file)
	if err != nil {
		return nil, err
	}
	if len(data) == 0 {
		return []byte("[]"), nil
	}
	return data, nil
}

func appendLog[T any](path string, entry T, limit int) error {
	file, err := os.OpenFile(path, os.O_CREATE|os.O_RDWR, 0o644)
	if err != nil {
		return err
	}
	defer file.Close()

	// Readers lock the same open file. Replacing it by rename would split the lock.
	if err := syscall.Flock(int(file.Fd()), syscall.LOCK_EX); err != nil {
		return err
	}
	previous, err := io.ReadAll(file)
	if err != nil {
		return err
	}
	var entries []T
	if json.Unmarshal(previous, &entries) != nil {
		// An interrupted write can leave an empty or truncated log.
		entries = nil
	}
	entries = append(entries, entry)
	if len(entries) > limit {
		entries = entries[len(entries)-limit:]
	}
	data, err := json.Marshal(entries)
	if err != nil {
		return err
	}
	if err := writeLog(file, data); err != nil {
		return errors.Join(err, writeLog(file, previous))
	}
	return nil
}

func writeLog(file *os.File, data []byte) error {
	if _, err := file.WriteAt(data, 0); err != nil {
		return err
	}
	return file.Truncate(int64(len(data)))
}
