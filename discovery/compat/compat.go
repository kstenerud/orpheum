// SPDX-License-Identifier: AGPL-3.0-or-later

package compat

import (
	"maps"
	"net/url"
	"regexp"
	"slices"
	"strconv"
	"strings"
)

// Path is where a core and every discovery answer the question, outside every versioned prefix
// (D586 §6).
const Path = "/.well-known/orpheum/compat"

// The query's keys that name the version of the answer an asker expects: AnswerVersionKey from
// version 2 on, and CompatKey, version 1's, which every answerer before version 2 reads alone. An
// answerer reads AnswerVersionKey, then CompatKey (D785 §2).
const (
	AnswerVersionKey = "answerVersion"
	CompatKey        = "compat"
)

// Role is what an asker or an answerer is.
type Role string

// The roles. An asker is a web client, a loader, a native app or a core; an answerer is a core or a
// discovery. A role a question names that is none of these is read as RoleUnknown. The values never
// change: every release's asker and answerer says them.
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

// Speaks is the range a side speaks on each boundary it names, by the boundary's name: one of the
// Boundary constants, or one a later release names.
type Speaks map[string]Range

// The boundaries' names, which never change: they are in signed release records' needs and in every
// answerer's speaks, and an answerer before version 2 reads a name in lower case and digits joined by
// a dash alone (D785 §4). The web's compat.ts names them too, and both are held to the twin fixture
// testdata/boundaries.json: TestBoundaries_AreTheTwinFixturesNames.
const (
	// BoundaryAPI is the major the API's prefix names.
	BoundaryAPI = "api"
	// BoundaryLoader is the major of the discovery's loader interface a built client speaks.
	BoundaryLoader = "loader"
	// BoundaryDiscoveryCore is the major of the protocol between a discovery and a core.
	BoundaryDiscoveryCore = "discovery-core"
	// BoundaryProtocol is the core's protocol version (D675 §4).
	BoundaryProtocol = "protocol"
	// BoundaryTogether is the protocol's range under the name askers before D675 know, kept for them.
	BoundaryTogether = "together"
)

// GreasePrefix begins a boundary no answerer ever names: an asker names one, "grease-<n>:0-0", beside
// what it speaks, so that an answerer that refuses or misjudges a question naming a boundary it does
// not know is found by its first asker, not by the first release that adds a boundary (D785 §4).
const GreasePrefix = "grease-"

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
	// AnswerVersion is the version of the answer to write: the one the asker named where this
	// package writes it, and Version otherwise.
	AnswerVersion int
	Role          Role
	// Name is the asker's codebase's name (D675 §6), "orpheum-web"; empty for none said.
	Name    string
	Release string
	Speaks  Speaks
}

// boundaryName is a boundary's name as a question may spell it.
var boundaryName = regexp.MustCompile(`^[a-z0-9]+(?:-[a-z0-9]+)*$`)

// QuestionOf reads a question from a GET's query: answerVersion, or where it has none version 1's
// compat; role, name, release and speaks ("api:1-1,loader:1-1"). Nothing in it is an error: a field
// missing or malformed is read as unsaid, and a version of the answer that is none or unknown as
// Version.
func QuestionOf(query url.Values) Question {
	asked := query.Get(CompatKey)
	if query.Has(AnswerVersionKey) {
		asked = query.Get(AnswerVersionKey)
	}
	return Question{
		AnswerVersion: answerVersionOf(asked),
		Role:          roleOf(query.Get("role")),
		Name:          query.Get("name"),
		Release:       query.Get("release"),
		Speaks:        speaksOf(query.Get("speaks")),
	}
}

// QueryOf is question as an asker of this release writes it into a GET's query: asking for Version,
// the newest this package reads, and naming the grease boundary grease beside what it speaks
// (GreasePrefix). The question's own AnswerVersion is not read.
func QueryOf(question Question, grease int) url.Values {
	speaks := make([]string, 0, len(question.Speaks)+1)
	for _, name := range slices.Sorted(maps.Keys(question.Speaks)) {
		versions := question.Speaks[name]
		speaks = append(speaks, name+":"+strconv.Itoa(versions.Oldest())+"-"+strconv.Itoa(versions.Newest()))
	}
	speaks = append(speaks, GreasePrefix+strconv.Itoa(grease)+":0-0")
	query := url.Values{
		AnswerVersionKey: {strconv.Itoa(Version)}, "role": {string(question.Role)},
		"release": {question.Release}, "speaks": {strings.Join(speaks, ",")},
	}
	if question.Name != "" {
		query.Set("name", question.Name)
	}
	return query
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
