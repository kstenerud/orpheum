// SPDX-License-Identifier: AGPL-3.0-or-later

package compat

import (
	"net/url"
	"regexp"
	"strconv"
	"strings"
)

// Path is where a core and every discovery answer the question, outside every versioned prefix
// (D586 §6).
const Path = "/.well-known/orpheum/compat"

// Version is the newest version of the answer this package writes: what a question naming none,
// or one it does not know, is answered in (D586 §7).
const Version = 1

// Role is what an asker or an answerer is.
type Role string

// The roles. An asker is a web client, a loader, a native app or a core; an answerer is a core or a
// discovery. A role a question names that is none of these is read as RoleUnknown.
const (
	RoleUnknown   Role = ""
	RoleWebClient Role = "web-client"
	RoleLoader    Role = "loader"
	RoleNative    Role = "native"
	RoleCore      Role = "core"
	RoleDiscovery Role = "discovery"
)

// Range is the versions of one boundary a side speaks, from its oldest to its newest, both
// included: [oldest, newest] on the wire.
type Range [2]int

// RangeOf is the range from oldest to newest.
func RangeOf(oldest, newest int) Range {
	return Range{oldest, newest}
}

// Oldest is the oldest version the range holds.
func (versions Range) Oldest() int {
	return versions[0]
}

// Newest is the newest version the range holds.
func (versions Range) Newest() int {
	return versions[1]
}

// Speaks is the range a side speaks on each boundary it names, by the boundary's name ("api",
// "loader", "discovery-core", "together").
type Speaks map[string]Range

// Verdict is which side, if either, is too old for the other.
type Verdict string

// The verdicts. An asker shows one it does not know as it shows VerdictUnknown.
const (
	VerdictOK             Verdict = "ok"
	VerdictAskerTooOld    Verdict = "askerTooOld"
	VerdictAnswererTooOld Verdict = "answererTooOld"
	VerdictUnknown        Verdict = "unknown"
)

// Question is what an asker says of itself: the version of the answer it expects, its role, its
// release and what it speaks. Speaks is nil when the asker said none, or nothing readable.
type Question struct {
	Compat int
	Role   Role
	// Name is the asker's codebase's name (D675 §6), "orpheum-web"; empty for none said.
	Name    string
	Release string
	Speaks  Speaks
}

// boundaryName is a boundary's name as a question may spell it.
var boundaryName = regexp.MustCompile(`^[a-z0-9]+(?:-[a-z0-9]+)*$`)

// QuestionOf reads a question from a GET's query: compat, role, name, release and speaks
// ("api:1-1,loader:1-1"). Nothing in it is an error: a field missing or malformed is read as
// unsaid, and a version of the answer that is none or unknown as Version.
func QuestionOf(query url.Values) Question {
	return Question{
		Compat:  answerVersionOf(query.Get("compat")),
		Role:    roleOf(query.Get("role")),
		Name:    query.Get("name"),
		Release: query.Get("release"),
		Speaks:  speaksOf(query.Get("speaks")),
	}
}

// answerVersionOf is the version of the answer text names when this package writes it, and
// Version, the newest it knows, otherwise.
func answerVersionOf(text string) int {
	asked, err := strconv.Atoi(text)
	if err != nil || asked < 1 || asked > Version {
		return Version
	}
	return asked
}

// roleOf is the role text names, or RoleUnknown.
func roleOf(text string) Role {
	switch role := Role(text); role {
	case RoleWebClient, RoleLoader, RoleNative, RoleCore, RoleDiscovery:
		return role
	case RoleUnknown:
		return RoleUnknown
	default:
		return RoleUnknown
	}
}

// speaksOf reads "name:oldest-newest,…", and is nil unless every entry reads, each boundary is
// named once and each range is in order: an answer judged on part of what an asker said could
// name the wrong side.
func speaksOf(text string) Speaks {
	if text == "" {
		return nil
	}
	speaks := Speaks{}
	for entry := range strings.SplitSeq(text, ",") {
		name, versions, hasColon := strings.Cut(entry, ":")
		oldestText, newestText, hasDash := strings.Cut(versions, "-")
		oldest, isOldest := versionOf(oldestText)
		newest, isNewest := versionOf(newestText)
		_, isRepeat := speaks[name]
		if !hasColon || !hasDash || !isOldest || !isNewest || oldest > newest || isRepeat ||
			!boundaryName.MatchString(name) {
			return nil
		}
		speaks[name] = RangeOf(oldest, newest)
	}
	return speaks
}

// versionOf reads a version written in plain digits: no sign, no space and no leading zero.
func versionOf(text string) (int, bool) {
	version, err := strconv.Atoi(text)
	if err != nil || version < 0 || strconv.Itoa(version) != text {
		return 0, false
	}
	return version, true
}

// VerdictOf is the answering side's verdict over the boundaries both sides name: the asker too old
// when its newest on one is older than the answerer's oldest, the answerer too old when its newest
// is older than the asker's oldest, and unknown when they name no boundary in common. An asker too
// old on one boundary is told so even when the answerer is too old on another: the answerer's own
// client, which reloading fetches, is the one that matches it.
func VerdictOf(asker, answerer Speaks) Verdict {
	isShared, isAskerTooOld, isAnswererTooOld := false, false, false
	for name, asked := range asker {
		answered, isNamed := answerer[name]
		if !isNamed {
			continue
		}
		isShared = true
		isAskerTooOld = isAskerTooOld || asked.Newest() < answered.Oldest()
		isAnswererTooOld = isAnswererTooOld || asked.Oldest() > answered.Newest()
	}
	switch {
	case !isShared:
		return VerdictUnknown
	case isAskerTooOld:
		return VerdictAskerTooOld
	case isAnswererTooOld:
		return VerdictAnswererTooOld
	default:
		return VerdictOK
	}
}
