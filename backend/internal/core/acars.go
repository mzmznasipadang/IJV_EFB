// Package core holds the flight and ACARS domain rules shared by the modules. It does no I/O.
package core

import (
	"encoding/json"
	"regexp"
	"strconv"
	"strings"
)

var (
	callsignPattern = regexp.MustCompile(`^[A-Z0-9]{3,8}$`)
	// PCRE's \s without /u: ASCII whitespace only.
	telexSpace = regexp.MustCompile(`[\t\n\v\f\r ]+`)
)

const maxTelex = 1500

// ValidCallsign expects an already-uppercased callsign; it also guards the per-callsign log file name.
func ValidCallsign(callsign string) bool {
	return callsignPattern.MatchString(callsign)
}

// TelexText collapses whitespace, trims and uppercases text, and reports whether Hoppie can carry it:
// 1 to 1500 printable ASCII characters without "{" or "}", which would break Hoppie's message framing.
func TelexText(text string) (string, bool) {
	text = strings.Trim(telexSpace.ReplaceAllString(text, " "), " \t\n\r\x00\v")
	if len(text) == 0 || len(text) > maxTelex {
		return "", false
	}
	for index := range len(text) {
		if char := text[index]; char < 0x20 || char > 0x7E || char == '{' || char == '}' {
			return "", false
		}
	}
	// Checked first so ToUpper only sees ASCII and cannot fold a non-ASCII letter into the charset.
	return strings.ToUpper(text), true
}

// IsStation reports whether callsign is the ops station itself, so it never telexes or answers itself.
func IsStation(callsign, station string) bool {
	return strings.EqualFold(callsign, station)
}

// InboxAllowed grants the staff Inbox only to an exact vAMSYS Operations profile: the signed-in pilot,
// user and airline, the staff honorary rank, and explicit false/null for every ban, removal and freeze.
// Integers must be JSON integer literals, matching PHP's strict int comparison.
func InboxAllowed(pilot map[string]json.RawMessage, pilotID, userID, airlineID, rankID int64) bool {
	is := func(key, want string) bool {
		raw, ok := pilot[key]
		return ok && string(raw) == want
	}
	return is("id", strconv.FormatInt(pilotID, 10)) &&
		is("user_id", strconv.FormatInt(userID, 10)) &&
		is("airline_id", strconv.FormatInt(airlineID, 10)) &&
		is("honorary_rank_id", strconv.FormatInt(rankID, 10)) &&
		is("airline_ban", "false") &&
		is("platform_ban", "false") &&
		is("permanent_remove", "false") &&
		is("frozen_date", "null") &&
		is("deleted_at", "null")
}
