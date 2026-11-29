// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import "github.com/kstenerud/orpheum/discovery/strangerreport"

// TraceEntryBody is one entry of a failure's stack trace, as a page parsed it from its error's stack:
// the function, the page's own script file, and where in it (D590 §3). An entry not of that form is
// dropped, not refused, so one odd entry does not cost the report: no bound of its fields' is the
// API's, which would refuse it, but strangerreport.IsTraceEntry's, the one rule of a trace's entry
// every report keeps, signed in or not.
type TraceEntryBody struct {
	Function string `doc:"The function's name, or <anonymous>"                                         json:"function"` //nolint:lll // one struct tag
	File     string `doc:"One of the client's own script files, by its path: /assets/index-1a2b3c.js" json:"file"`      //nolint:lll // one struct tag
	Line     int64  `doc:"The line in the file, from 1"                                                json:"line"`
	Column   int64  `doc:"The column in the line, from 1"                                              json:"column"`
}

// traceEntries are the entries of trace that have a trace entry's form; the others are dropped.
func traceEntries(trace []TraceEntryBody) []strangerreport.TraceEntry {
	entries := make([]strangerreport.TraceEntry, 0, len(trace))
	for _, entry := range trace {
		entries = append(entries, strangerreport.TraceEntry(entry))
	}
	return strangerreport.TraceEntries(entries)
}
