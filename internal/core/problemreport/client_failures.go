// SPDX-License-Identifier: AGPL-3.0-or-later

package problemreport

import (
	"fmt"
	"strings"
	"time"
	"unicode"

	"github.com/kstenerud/orpheum/pkg/strictjson"
)

// ClientFailure is one of the failures the reporting page met in its load before the report, as
// its own list keeps them (D590 §2): what the console said, a player's failure's code and what
// failed, and when. The page sends them whether or not it could send each to the core's log, so a
// failure met signed out is in the report too.
type ClientFailure struct {
	At time.Time
	// Code is a player's failure's code (its PlaybackFailure), empty for any other failure.
	Code string
	// WhatFailed is what failed where the player says; Text the failure's line. Both are the page's
	// own words, scrubbed like any free text.
	WhatFailed, Text string
}

// MaxClientFailures is how many of a page's failures a report holds: as many as the page keeps.
const MaxClientFailures = 20

// gatheredClientFailure is a ClientFailure as a report's gathering keeps it.
type gatheredClientFailure struct {
	FailedAtMs int64  `json:"failedAtMs"`
	Code       string `json:"code,omitempty"`
	WhatFailed string `json:"whatFailed,omitempty"`
	Text       string `json:"text"`
}

// UnmarshalJSON reads a page's failure as a report's gathering writes it, or as a core before this
// one wrote it, its time then atMs (D783 §7). The older reading goes after one release.
func (gathered *gatheredClientFailure) UnmarshalJSON(data []byte) error {
	type written gatheredClientFailure
	var read struct {
		written
		// Older name: read once from a file written before D783 §7; it goes after one release.
		AtMs *int64 `json:"atMs"`
	}
	if err := strictjson.Unmarshal(data, &read); err != nil {
		return fmt.Errorf("read a report's page failure: %w", err)
	}
	*gathered = gatheredClientFailure(read.written)
	gathered.FailedAtMs = writtenOrOlder(gathered.FailedAtMs, read.AtMs)
	return nil
}

// writtenOrOlder is an instant a report's gathering keeps, as written, else as an older core wrote it
// under its older name, else none (D783 §7).
func writtenOrOlder(writtenMs int64, olderMs *int64) int64 {
	if writtenMs == 0 && olderMs != nil {
		return *olderMs
	}
	return writtenMs
}

// gatherClientFailures is the page's list as a report keeps it, its newest MaxClientFailures.
func gatherClientFailures(failures []ClientFailure) []gatheredClientFailure {
	if len(failures) > MaxClientFailures {
		failures = failures[len(failures)-MaxClientFailures:]
	}
	gathered := make([]gatheredClientFailure, 0, len(failures))
	for _, each := range failures {
		gathered = append(gathered, gatheredClientFailure{
			FailedAtMs: each.At.UnixMilli(), Code: each.Code, WhatFailed: each.WhatFailed, Text: each.Text,
		})
	}
	return gathered
}

func (gathered gatheredClientFailure) clientFailure() ClientFailure {
	return ClientFailure{
		At: time.UnixMilli(gathered.FailedAtMs).UTC(), Code: gathered.Code, WhatFailed: gathered.WhatFailed,
		Text: gathered.Text,
	}
}

// clientFailureModel is one of the page's failures, its words made safe.
type clientFailureModel struct {
	at               time.Time
	code             string
	whatFailed, said text
}

// clientFailuresSection lists the page's own failures as an indented code block, one a line, so no
// word of the page's is read as Markdown, HTML or a link: a line cannot end the block, for each
// is made one line and starts with its time, and its text is escaped as every gathered text is.
func (built *model) clientFailuresSection(out *strings.Builder) {
	if len(built.clientFailures) == 0 {
		return
	}
	writeLines(out, "## The page's own failures", "",
		fmt.Sprintf("The last %d failures the page met before the report, oldest first, sent to the log or not.",
			len(built.clientFailures)), "")
	for _, each := range built.clientFailures {
		line := each.at.UTC().Format(lineTime) + " " + orDash(oneWord(each.code)) + " " +
			oneLine(each.said.read(built.options))
		if whatFailed := oneLine(each.whatFailed.read(built.options)); whatFailed != "" {
			line += " (what failed: " + whatFailed + ")"
		}
		writeLines(out, "    "+escape(line))
	}
	writeLines(out, "")
}

// oneLine is words with every control character and line or paragraph end made a space.
func oneLine(words string) string {
	return strings.Map(func(each rune) rune {
		if unicode.IsControl(each) || unicode.In(each, unicode.Zl, unicode.Zp) {
			return ' '
		}
		return each
	}, words)
}

// oneWord is a code kept to the letters, digits and underscores a code has.
func oneWord(code string) string {
	return strings.Map(func(each rune) rune {
		if each == '_' || (each < unicode.MaxASCII && (unicode.IsLetter(each) || unicode.IsDigit(each))) {
			return each
		}
		return -1
	}, code)
}
