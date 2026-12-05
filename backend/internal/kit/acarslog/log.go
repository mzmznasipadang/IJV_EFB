package acarslog

import (
	"encoding/json"
	"errors"
	"io"
	"os"
	"path/filepath"
	"regexp"
	"syscall"
)

const (
	maxEntries = 50
	// Ops staff replies must survive a burst of unsolicited telex to the station.
	maxInboxMessages = 500
)

var callsignPattern = regexp.MustCompile(`^[A-Z0-9]{3,8}$`)

type Entry struct {
	Time int64  `json:"time"`
	Dir  string `json:"dir"`
	Type string `json:"type"`
	Text string `json:"text"`
}

type InboxMessage struct {
	Time int64  `json:"time"`
	From string `json:"from"`
	Text string `json:"text"`
}

type JSONLog struct {
	Dir string
}

func (log JSONLog) Append(callsign string, entry Entry) error {
	if !callsignPattern.MatchString(callsign) {
		return nil
	}
	return appendLog(filepath.Join(log.Dir, callsign+".json"), entry, maxEntries)
}

func (log JSONLog) AppendInbox(message InboxMessage) error {
	// Keep staff telex outside the namespace served by the callsign history endpoint.
	return appendLog(filepath.Join(log.Dir, ".inbox.json"), message, maxInboxMessages)
}

func appendLog[T any](path string, entry T, limit int) error {
	file, err := os.OpenFile(path, os.O_CREATE|os.O_RDWR, 0o644)
	if err != nil {
		return err
	}
	defer file.Close()

	// PHP writers lock the same open file. Replacing it by rename would split the lock.
	if err := syscall.Flock(int(file.Fd()), syscall.LOCK_EX); err != nil {
		return err
	}
	previous, err := io.ReadAll(file)
	if err != nil {
		return err
	}
	var entries []T
	if json.Unmarshal(previous, &entries) != nil {
		// An interrupted PHP write can leave an empty or truncated log.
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
