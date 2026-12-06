// Package auth signs pilots in with vAMSYS (OAuth with PKCE) and guards the EFB behind their session.
package auth

import (
	"bytes"
	"context"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	_ "embed"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"html/template"
	"io"
	"log"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"

	"ijvefb/internal/kit/session"
	"ijvefb/internal/kit/vamsys"
	"ijvefb/internal/kit/vite"
)

// phpSpace is the character set PHP's trim() strips.
const phpSpace = " \t\n\r\x00\v"

var (
	//go:embed login.html
	loginHTML string
	loginPage = template.Must(template.New("login").Parse(loginHTML))

	simbriefPattern = regexp.MustCompile(`^[A-Za-z0-9_.-]{1,40}$`)
	heroImages      = map[string]bool{".jpg": true, ".jpeg": true, ".png": true, ".webp": true}
)

// Session is what the EFB keeps per browser. The JSON names are the PHP session keys.
type Session struct {
	Authenticated   bool               `json:"authenticated,omitempty"`
	PilotName       string             `json:"pilot_name,omitempty"`
	PilotCallsign   string             `json:"pilot_callsign,omitempty"`
	VamsysUserID    int64              `json:"vamsys_user_id,omitempty"`
	VamsysPilotID   int64              `json:"vamsys_pilot_id,omitempty"`
	VamsysAirlineID *int64             `json:"vamsys_airline_id,omitempty"`
	FlightToken     *vamsys.PilotToken `json:"flight_token,omitempty"`
	FlightTokenAt   int64              `json:"flight_token_at,omitempty"`
	FreshLogin      bool               `json:"fresh_login,omitempty"`
	OAuthState      string             `json:"oauth_state,omitempty"`
	OAuthVerifier   string             `json:"oauth_verifier,omitempty"`
	SimbriefID      string             `json:"simbrief_id,omitempty"`
	AcarsPref       string             `json:"acars_pref,omitempty"`
	TelexAt         int64              `json:"telex_at,omitempty"`
}

type Store = session.Store[Session]

type Module struct {
	Sessions    *Store
	Vamsys      vamsys.Client
	ClientID    string
	RedirectURI string
	Root        string // web root holding login-bg/ and the built UI
	OpsClientID string
	OpsSecret   string
	refreshMu   sync.Mutex
	airportsMu  sync.Mutex
	airports    map[int64]vamsys.Airport // resolved airports never change
}

// Pilot is the signed-in session of the current request.
type Pilot struct {
	Session
	id       string
	sessions *Store
}

// Update changes the stored session atomically; see session.Store.Update.
func (pilot Pilot) Update(change func(*Session) error) error {
	return pilot.sessions.Update(pilot.id, change)
}

type pilotKey struct{}

// FromContext returns the pilot that Require admitted.
func FromContext(ctx context.Context) Pilot {
	pilot, _ := ctx.Value(pilotKey{}).(Pilot)
	return pilot
}

func (module *Module) Register(mux *http.ServeMux) {
	mux.HandleFunc("/{$}", module.login)
	mux.HandleFunc("/index.php", module.login)
}

// Require serves next only to a signed-in pilot, and denied to everyone else.
func (module *Module) Require(next http.Handler, denied http.HandlerFunc) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodPost && !sameOrigin(r) {
			w.WriteHeader(http.StatusForbidden)
			return
		}
		id, data, ok := module.Sessions.Load(r)
		if !ok || !data.Authenticated {
			denied(w, r)
			return
		}
		pilot := Pilot{Session: data, id: id, sessions: module.Sessions}
		next.ServeHTTP(w, r.WithContext(context.WithValue(r.Context(), pilotKey{}, pilot)))
	})
}

func sameOrigin(r *http.Request) bool {
	origin := r.Header.Get("Origin")
	if origin == "" {
		return true
	}
	u, err := url.Parse(origin)
	return err == nil && (u.Scheme == "http" || u.Scheme == "https") && u.Host == r.Host
}

func ToLogin(w http.ResponseWriter, r *http.Request) {
	http.Redirect(w, r, "/index.php", http.StatusFound)
}

// Logout ends the session. Callers route only POST here: a cross-site GET link must not sign a pilot out.
func Logout(w http.ResponseWriter, r *http.Request) {
	pilot := FromContext(r.Context())
	if err := pilot.sessions.Destroy(pilot.id); err != nil {
		log.Printf("destroy session: %v", err)
	}
	ToLogin(w, r)
}

type loginView struct {
	Error  string
	CSS    []string
	Images []string
	Year   int
}

func (module *Module) login(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Referrer-Policy", "no-referrer")
	// The container healthcheck renders this page every 15 s; it must not leave a session file behind.
	_, healthcheck := r.Header[http.CanonicalHeaderKey("X-EFB-Healthcheck")]
	var (
		id      string
		current Session
		ok      bool
	)
	if !healthcheck {
		id, current, ok = module.Sessions.Load(r)
	}
	if current.Authenticated {
		http.Redirect(w, r, "/ops/index.php", http.StatusFound)
		return
	}

	status, view := http.StatusOK, loginView{}
	query := r.URL.Query()
	if query.Has("code") || query.Has("error") {
		// Consume the state on every callback so it can never be replayed.
		verifier, valid := "", false
		consume := func(s *Session) error {
			valid = query.Has("state") && s.OAuthState != "" && s.OAuthVerifier != "" &&
				subtle.ConstantTimeCompare([]byte(s.OAuthState), []byte(query.Get("state"))) == 1
			verifier = s.OAuthVerifier
			s.OAuthState, s.OAuthVerifier = "", ""
			return nil
		}
		if ok && module.Sessions.Update(id, consume) != nil {
			valid = false
		}
		if !valid {
			plain(w, http.StatusBadRequest, "The vAMSYS sign-in request has expired or is invalid. Return to the login page and try again.")
			return
		}
		if code := query.Get("code"); query.Has("error") || code == "" {
			status, view.Error = http.StatusBadRequest, "vAMSYS sign-in was not completed. Please try again."
		} else if status, view.Error = module.signIn(w, r, id, code, verifier); status == 0 {
			return
		}
	}

	post := r.Method == http.MethodPost
	var simbriefID, acarsPref string
	if post {
		simbriefID = strings.Trim(r.PostFormValue("simbrief_id"), phpSpace)
		if !simbriefPattern.MatchString(simbriefID) {
			simbriefID = ""
		}
		acarsPref = "none"
		if r.PostFormValue("acars_pref") == "hoppie" {
			acarsPref = "hoppie"
		}
	}
	var state, verifier string
	prepare := func(s *Session) error {
		if s.OAuthState == "" {
			s.OAuthState = hex.EncodeToString(random(16))
		}
		if s.OAuthVerifier == "" {
			s.OAuthVerifier = base64.RawURLEncoding.EncodeToString(random(32))
		}
		if post {
			s.SimbriefID, s.AcarsPref = simbriefID, acarsPref
		}
		state, verifier = s.OAuthState, s.OAuthVerifier
		return nil
	}
	switch {
	case healthcheck:
		_ = prepare(&current)
	case ok && module.Sessions.Update(id, prepare) == nil:
	default:
		var fresh Session
		_ = prepare(&fresh)
		if _, err := module.Sessions.Create(w, fresh); err != nil {
			log.Printf("create session: %v", err)
		}
	}

	if post {
		http.Redirect(w, r, module.authorizeURL(state, verifier), http.StatusSeeOther)
		return
	}
	if entry, ok := vite.MainEntry(module.Root); ok {
		view.CSS = entry.CSS
	}
	view.Images = heroImageURLs(filepath.Join(module.Root, "login-bg"))
	view.Year = time.Now().Year()
	render(w, status, loginPage, view)
}

// signIn finishes the OAuth callback. It returns 0 once it has redirected, or the status and message to show.
func (module *Module) signIn(w http.ResponseWriter, r *http.Request, id, code, verifier string) (int, string) {
	token, err := module.Vamsys.ExchangeCode(r.Context(), module.ClientID, module.RedirectURI, code, verifier)
	var user map[string]json.RawMessage
	if err == nil {
		user, err = module.Vamsys.PilotUser(r.Context(), token.Access)
	}
	if errors.Is(err, vamsys.ErrUnavailable) {
		return http.StatusBadGateway, "vAMSYS is unavailable right now. Try again in a few minutes."
	}
	profile, valid := parseUser(user)
	if err != nil || !valid {
		return http.StatusForbidden, "Sign-in failed. Check that your vAMSYS account is linked to this airline and try again."
	}
	// A new session ID at sign-in defeats session fixation.
	_, err = module.Sessions.Regenerate(w, id, func(s *Session) {
		s.PilotName = profile.PilotName
		s.PilotCallsign = profile.PilotCallsign
		s.VamsysUserID = profile.VamsysUserID
		s.VamsysPilotID = profile.VamsysPilotID
		s.VamsysAirlineID = profile.VamsysAirlineID
		s.FlightToken, s.FlightTokenAt = &token, time.Now().Unix()
		s.Authenticated = true
		s.FreshLogin = true
	})
	if err != nil {
		log.Printf("regenerate session: %v", err)
		return http.StatusInternalServerError, "The EFB could not start a session. Please try again."
	}
	http.Redirect(w, r, "/ops/index.php", http.StatusSeeOther)
	return 0, ""
}

// parseUser requires integer user and pilot IDs and a callsign, as the PHP sign-in did.
func parseUser(user map[string]json.RawMessage) (Session, bool) {
	var pilot map[string]json.RawMessage
	_ = json.Unmarshal(user["pilot"], &pilot)
	userID, userOK := jsonInt(user["id"])
	pilotID, pilotOK := jsonInt(pilot["id"])
	var callsign, first, last string
	_ = json.Unmarshal(pilot["username"], &callsign)
	if !userOK || !pilotOK || strings.Trim(callsign, phpSpace) == "" {
		return Session{}, false
	}
	_ = json.Unmarshal(user["first_name"], &first)
	_ = json.Unmarshal(user["last_name"], &last)
	profile := Session{PilotCallsign: callsign, VamsysUserID: userID, VamsysPilotID: pilotID}
	if profile.PilotName = strings.Trim(first+" "+last, phpSpace); profile.PilotName == "" {
		profile.PilotName = callsign
	}
	if airlineID, ok := jsonInt(pilot["airline_id"]); ok {
		profile.VamsysAirlineID = &airlineID
	}
	return profile, true
}

// jsonInt accepts only a JSON integer literal, like PHP's is_int after json_decode.
func jsonInt(raw json.RawMessage) (int64, bool) {
	value, err := strconv.ParseInt(string(raw), 10, 64)
	return value, err == nil
}

func (module *Module) authorizeURL(state, verifier string) string {
	challenge := sha256.Sum256([]byte(verifier))
	const scope = "identity:basic pilot:read flights:read activities:read"
	params := [][2]string{
		{"client_id", module.ClientID},
		{"redirect_uri", module.RedirectURI},
		{"response_type", "code"},
		{"scope", scope},
		{"state", state},
		{"code_challenge", base64.RawURLEncoding.EncodeToString(challenge[:])},
		{"code_challenge_method", "S256"},
	}
	var target strings.Builder
	target.WriteString(module.Vamsys.BaseURL + "/oauth/authorize?")
	for index, param := range params {
		if index > 0 {
			target.WriteByte('&')
		}
		target.WriteString(rawURLEncode(param[0]) + "=" + rawURLEncode(param[1]))
	}
	return target.String()
}

// heroImageURLs lists the login photos; dropping a file into login-bg/ adds it to the rotation.
func heroImageURLs(dir string) []string {
	entries, _ := os.ReadDir(dir)
	images := []string{}
	for _, entry := range entries {
		name := entry.Name()
		if !entry.IsDir() && !strings.HasPrefix(name, ".") && heroImages[strings.ToLower(filepath.Ext(name))] {
			images = append(images, "/login-bg/"+rawURLEncode(name))
		}
	}
	return images
}

// rawURLEncode matches PHP's rawurlencode (RFC 3986): spaces become %20, not +.
func rawURLEncode(text string) string {
	return strings.ReplaceAll(url.QueryEscape(text), "+", "%20")
}

func random(size int) []byte {
	data := make([]byte, size)
	_, _ = rand.Read(data) // crypto/rand.Read never fails
	return data
}

func render(w http.ResponseWriter, status int, page *template.Template, view any) {
	var body bytes.Buffer
	if err := page.Execute(&body, view); err != nil {
		log.Printf("render %s: %v", page.Name(), err)
		plain(w, http.StatusInternalServerError, "The page could not be rendered.")
		return
	}
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.WriteHeader(status)
	_, _ = body.WriteTo(w)
}

func plain(w http.ResponseWriter, status int, text string) {
	w.Header().Set("Content-Type", "text/plain; charset=utf-8")
	w.WriteHeader(status)
	_, _ = io.WriteString(w, text)
}
