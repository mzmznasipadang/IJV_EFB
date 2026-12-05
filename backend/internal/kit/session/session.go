// Package session is a small file-backed session store: one JSON file per session, named by its random ID.
package session

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io/fs"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"sync"
	"time"
)

const (
	Cookie = "efb_session"
	// TTL keeps pilots signed in for 7 days, so vAMSYS is only asked again after that or after Sign out.
	TTL = 7 * 24 * time.Hour
)

var idPattern = regexp.MustCompile(`^[0-9a-f]{64}$`)

// Store keeps sessions of type T in Dir. Only IDs it issued are ever loaded (strict mode).
type Store[T any] struct {
	Dir string

	// mu serializes read-modify-write so concurrent requests of one session cannot lose updates.
	mu sync.Mutex
}

// Load returns the session named by the request's cookie, if the store issued it and it has not expired.
func (store *Store[T]) Load(r *http.Request) (id string, data T, ok bool) {
	cookie, err := r.Cookie(Cookie)
	if err != nil || !idPattern.MatchString(cookie.Value) {
		return "", data, false
	}
	data, err = store.read(cookie.Value)
	return cookie.Value, data, err == nil
}

// Create saves data under a new ID and sends its cookie.
func (store *Store[T]) Create(w http.ResponseWriter, data T) (string, error) {
	store.mu.Lock()
	defer store.mu.Unlock()
	return store.create(w, data)
}

// Update applies change to the stored session and saves it, unless change returns an error.
// It returns fs.ErrNotExist when the session is gone or expired.
func (store *Store[T]) Update(id string, change func(*T) error) error {
	store.mu.Lock()
	defer store.mu.Unlock()
	data, err := store.read(id)
	if err != nil {
		return err
	}
	if err := change(&data); err != nil {
		return err
	}
	return store.write(id, data)
}

// Regenerate moves the session to a new ID after applying change, deletes the old one and sends the new cookie.
// A new ID at sign-in stops session fixation.
func (store *Store[T]) Regenerate(w http.ResponseWriter, id string, change func(*T)) (string, error) {
	store.mu.Lock()
	defer store.mu.Unlock()
	data, err := store.read(id)
	if err != nil {
		return "", err
	}
	change(&data)
	if err := os.Remove(store.path(id)); err != nil {
		return "", err
	}
	return store.create(w, data)
}

func (store *Store[T]) Destroy(id string) error {
	store.mu.Lock()
	defer store.mu.Unlock()
	err := os.Remove(store.path(id))
	if errors.Is(err, fs.ErrNotExist) {
		return nil
	}
	return err
}

// Collect deletes every regular file older than TTL, including abandoned temp files and old PHP sess_* files.
func (store *Store[T]) Collect() error {
	entries, err := os.ReadDir(store.Dir)
	if err != nil {
		return err
	}
	cutoff := time.Now().Add(-TTL)
	var errs []error
	for _, entry := range entries {
		info, err := entry.Info()
		if err != nil || !info.Mode().IsRegular() || info.ModTime().After(cutoff) {
			continue
		}
		if err := os.Remove(filepath.Join(store.Dir, entry.Name())); err != nil && !errors.Is(err, fs.ErrNotExist) {
			errs = append(errs, err)
		}
	}
	return errors.Join(errs...)
}

func (store *Store[T]) path(id string) string {
	return filepath.Join(store.Dir, id)
}

// read treats a session as expired TTL after its last save.
func (store *Store[T]) read(id string) (data T, err error) {
	path := store.path(id)
	info, err := os.Stat(path)
	if err != nil {
		return data, err
	}
	if time.Since(info.ModTime()) > TTL {
		return data, fs.ErrNotExist
	}
	raw, err := os.ReadFile(path)
	if err != nil {
		return data, err
	}
	return data, json.Unmarshal(raw, &data)
}

func (store *Store[T]) create(w http.ResponseWriter, data T) (string, error) {
	id := make([]byte, 32)
	_, _ = rand.Read(id) // crypto/rand.Read never fails
	name := hex.EncodeToString(id)
	if err := store.write(name, data); err != nil {
		return "", err
	}
	http.SetCookie(w, &http.Cookie{
		Name:     Cookie,
		Value:    name,
		Path:     "/",
		MaxAge:   int(TTL / time.Second),
		HttpOnly: true,
		Secure:   true,
		SameSite: http.SameSiteLaxMode,
	})
	return name, nil
}

// write replaces the file by rename so a concurrent Load never reads a partial session.
func (store *Store[T]) write(id string, data T) error {
	raw, err := json.Marshal(data)
	if err != nil {
		return err
	}
	file, err := os.CreateTemp(store.Dir, ".tmp-") // mode 0600
	if err != nil {
		return err
	}
	_, err = file.Write(raw)
	if closeErr := file.Close(); err == nil {
		err = closeErr
	}
	if err == nil {
		err = os.Rename(file.Name(), store.path(id))
	}
	if err != nil {
		_ = os.Remove(file.Name())
	}
	return err
}
