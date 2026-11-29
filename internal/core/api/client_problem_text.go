// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"regexp"
	"strconv"
	"strings"
	"unicode"
)

// isPlainText is whether text has the form of every text a page's report holds, signed in or not
// (D590 §3), its API pattern ^[^\p{Cc}\p{Zl}\p{Zp}]*$: no control character, so no line end and no
// terminal escape, nor a line or paragraph separator, so a sender writes nothing into the log but its
// one line's words.
func isPlainText(text string) bool {
	return !strings.ContainsFunc(text, func(letter rune) bool {
		return unicode.Is(unicode.Cc, letter) || unicode.Is(unicode.Zl, letter) || unicode.Is(unicode.Zp, letter)
	})
}

// TraceEntryBody is one entry of a failure's stack trace, as a page parsed it from its error's stack:
// the function, the page's own script file, and where in it (D590 §3). An entry not of that form is
// dropped, not refused, so one odd entry does not cost the report: no bound of its fields' is the
// API's, which would refuse it, but isTraceEntry's.
type TraceEntryBody struct {
	Function string `doc:"The function's name, or <anonymous>"                                         json:"function"` //nolint:lll // one struct tag
	File     string `doc:"One of the client's own script files, by its path: /assets/index-1a2b3c.js" json:"file"`      //nolint:lll // one struct tag
	Line     int64  `doc:"The line in the file, from 1"                                                json:"line"`
	Column   int64  `doc:"The column in the line, from 1"                                              json:"column"`
}

// traceFunctionMost is the longest function's name a trace entry holds, and traceFileMost its file.
const (
	traceFunctionMost = 100
	traceFileMost     = 200
)

// tracePlaceMost is the furthest line or column a trace entry names: a minified script is one long
// line.
const tracePlaceMost = 10_000_000

// traceFunctionForm is a function's name as a stack names it: an identifier or a dotted path of them
// (Object.method), or an anonymous function's mark.
var traceFunctionForm = regexp.MustCompile(
	`^(?:[A-Za-z_$][A-Za-z0-9_$]*(?:\.[A-Za-z_$][A-Za-z0-9_$]*)*|<anonymous>)$`)

// traceFileForm is one of the client's own built script files, by its path.
var traceFileForm = regexp.MustCompile(`^/assets/[A-Za-z0-9_-]+\.js$`)

// isTraceEntry is whether entry has a trace entry's form: a function's name, one of the client's own
// script files, and a line and a column within tracePlaceMost.
func isTraceEntry(entry TraceEntryBody) bool {
	return len(entry.Function) <= traceFunctionMost && traceFunctionForm.MatchString(entry.Function) &&
		len(entry.File) <= traceFileMost && traceFileForm.MatchString(entry.File) &&
		entry.Line >= 1 && entry.Line <= tracePlaceMost && entry.Column >= 1 && entry.Column <= tracePlaceMost
}

// traceEntries are the entries of trace that have a trace entry's form; the others are dropped.
func traceEntries(trace []TraceEntryBody) []TraceEntryBody {
	kept := make([]TraceEntryBody, 0, len(trace))
	for _, entry := range trace {
		if isTraceEntry(entry) {
			kept = append(kept, entry)
		}
	}
	return kept
}

// traceText is trace as one line for the log, each entry "function file:line:column", "; " between.
func traceText(trace []TraceEntryBody) string {
	entries := make([]string, 0, len(trace))
	for _, entry := range trace {
		entries = append(entries, entry.Function+" "+entry.File+":"+strconv.FormatInt(entry.Line, 10)+":"+
			strconv.FormatInt(entry.Column, 10))
	}
	return strings.Join(entries, "; ")
}
