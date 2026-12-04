// SPDX-License-Identifier: AGPL-3.0-or-later

package problemreport

import (
	"fmt"
	"log/slog"
	"net/netip"
	"strconv"
	"strings"
	"time"

	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// shapeKey says whether a log key's string values are only shape: an enum the code chose, never a
// title, a path, a name, an address, a URL or free text. Their values are kept as logged. The list
// is short on purpose (default deny, D524 "How"): a key not on it has its value named. Surveyed from
// the logger calls under internal/ and cmd/ on 2026-11-19 and again on 2026-12-01, when the words
// that say what happened (an error's code, a playback's delivery and why) joined it. A logger call
// giving one of these keys a value that is not a constant is one the test
// TestShapeKeys_EveryLoggerCallGivesThemAValueTheCodeChose lists as reviewed, with why its value
// comes from a closed set; any other fails it.
func shapeKey(key string) bool {
	switch key {
	case slogx.EventKey, // a constant camelCase event
		slogx.RequestIDKey,   // a random request ID
		"kind",               // a job's, a note's, an attempt's kind
		"jobKind",            // a job's kind
		"action",             // a together or cast event's action
		"state",              // a listing's, a group's or a progress' state
		"outcome",            // a request's or an answer's outcome
		"libraryIds",         // a scan's libraries: their ids, comma-joined numbers
		"mechanism",          // how a connection was made
		"method",             // an HTTP or RPC method
		"chosenEncoder",      // the encoder FFmpeg was given
		"commandType",        // a node command's type
		"code",               // an API error's code, or a page's failure's, one word the API checks
		"operation",          // an API operation's ID
		"delivery",           // how a playback is delivered: direct, hls, ladder
		"decidedDelivery",    // the decision's delivery: direct, hls
		"profile",            // a converted film's profile: remux, h264
		"notDirectReasons",   // why a file is not played directly: decide's reasons
		"networkKind",        // a device's network as its browser says: wifi, mobile, unknown
		"mediaSessionAction", // a media-session action the API checks: play, pause
		"skippedBy",          // what hls.js moved a video over, the API checks: hole, nudge
		"soughtBy",           // what asked a seek, as command-source, the API checks
		"aimedBy",            // what a catch-up seek's aim rested on, a known note word
		"fromWhy",            // what had moved a sound before, a known note word
		"mediaSourceState",   // a player's MediaSource state, a known note word
		"castState":          // a cast's state as its castee says it, a known one
		return true
	}
	return false
}

// freeTextKey says whether a log key's string values are words kept for their sense (an error's,
// a refusal's): they are scrubbed, not named whole. "reason" is here and not a shape key: some
// callers log an error's words or a client's own under it.
func freeTextKey(key string) bool {
	switch key {
	case "err", "why", "reason", "cause", "failure", "detail", "problem", "userAgent":
		return true
	}
	return false
}

// redacted is what a secret logs as (internal/core/secrets): it names nothing, and is kept.
const redacted = "[redacted]"

// field is one log field as the report shows it.
type field struct {
	key   string
	value text
}

// lastSegment is a dotted key's own name, without its groups'.
func lastSegment(key string) string {
	if at := strings.LastIndexByte(key, '.'); at >= 0 {
		return key[at+1:]
	}
	return key
}

// fieldOf is a log field made safe: a number, a duration, a time or a boolean as logged; a string
// as logged under a shape key, scrubbed under a free-text key or when it holds a URL, named
// under any other (the scrubber
// then looks for it in free text too).
func (builder *builder) fieldOf(each slogx.Field) field {
	kept := func(words string) field { return field{key: each.Key, value: literal(words)} }
	value := each.Value
	var words string
	switch value.Kind() {
	case slog.KindInt64:
		return kept(strconv.FormatInt(value.Int64(), 10))
	case slog.KindUint64:
		return kept(strconv.FormatUint(value.Uint64(), 10))
	case slog.KindFloat64:
		return kept(strconv.FormatFloat(value.Float64(), 'g', -1, 64))
	case slog.KindBool:
		return kept(strconv.FormatBool(value.Bool()))
	case slog.KindDuration:
		return kept(value.Duration().String())
	case slog.KindTime:
		return kept(value.Time().UTC().Format(time.RFC3339Nano))
	case slog.KindString:
		words = value.String()
	case slog.KindAny, slog.KindGroup, slog.KindLogValuer:
		words = fmt.Sprint(value.Any())
	}
	key := lastSegment(each.Key)
	switch {
	case words == "" || words == redacted || shapeKey(key):
		return kept(words)
	case freeTextKey(key) || strings.Contains(words, "://"):
		// A URL is scrubbed, not named whole: its query, which may hold a token, is dropped from
		// the full form too.
		return field{key: each.Key, value: builder.freeText(words)}
	}
	return field{key: each.Key, value: named(builder.nameValue(words))}
}

// nameValue is the entry for a value a field or a fact gives whole: a known value's own kind, else
// a path's if it is absolute, an address's if it is one, else text's. The scrubber looks for it in
// free text after.
func (builder *builder) nameValue(value string) *entry {
	kind, other := KindText, false
	if found, ok := builder.known[value]; ok {
		kind, other = found.Kind, found.Other
	} else if strings.HasPrefix(value, "/") {
		kind = KindPath
	} else if _, err := netip.ParseAddr(value); err == nil {
		kind = KindAddress
	}
	builder.scrubber.know(kind, value, other)
	return builder.names.name(kind, value, other)
}
