// SPDX-License-Identifier: AGPL-3.0-or-later

package problemreport

import (
	"fmt"
	"strings"
	"time"

	"github.com/kstenerud/orpheum/discovery/strangerreport"
	"github.com/kstenerud/orpheum/pkg/strictjson"
)

// MaxStrangerReports is how many of the strangers' reports the core kept a report holds, the newest
// (D590 §3, D591 §2): no other list of the report's is of their kind, and a flood of them must not
// make a report nobody can post.
const MaxStrangerReports = 50

// noStrangers is why a core with no taker of strangers' reports holds none.
const noStrangers = "this core keeps no strangers' reports"

// Strangers are the reports pages with no sign-in sent, as the core's taker kept them when the report
// was made (D590 §3): their sender is not known, and nothing in them is a fact.
type Strangers struct {
	// Reports are the newest kept, the oldest first, at most MaxStrangerReports.
	Reports []strangerreport.Report
	// Absent is why none could be read; empty when they were.
	Absent string
}

// gatheredStranger is a stranger's report as a report's gathering keeps it: only what the taker
// vetted.
type gatheredStranger struct {
	// KeptAtMs is when the core's taker kept it.
	KeptAtMs int64                       `json:"keptAtMs"`
	Code     string                      `json:"code"`
	Message  string                      `json:"message,omitempty"`
	Page     string                      `json:"page"`
	Version  string                      `json:"version,omitempty"`
	Trace    []strangerreport.TraceEntry `json:"trace,omitempty"`
}

// UnmarshalJSON reads a stranger's report as a report's gathering writes it, or as a core before this
// one wrote it, its time then atMs (D783 §7). The older reading goes after one release.
func (gathered *gatheredStranger) UnmarshalJSON(data []byte) error {
	type written gatheredStranger
	var read struct {
		written
		// Older name: read once from a file written before D783 §7; it goes after one release.
		AtMs *int64 `json:"atMs"`
	}
	if err := strictjson.Unmarshal(data, &read); err != nil {
		return fmt.Errorf("read a report's stranger's report: %w", err)
	}
	*gathered = gatheredStranger(read.written)
	gathered.KeptAtMs = strictjson.WrittenOrOlder(gathered.KeptAtMs, read.AtMs)
	return nil
}

// gatheredStrangers are the strangers' reports as a report's gathering keeps them, or why there are
// none.
type gatheredStrangers struct {
	Reports []gatheredStranger `json:"reports,omitempty"`
	Absent  string             `json:"absent,omitempty"`
}

// gatherStrangers are the newest MaxStrangerReports strangers' reports newest reads, or why there
// are none; a newest of nil is a core with no taker. Nothing of theirs goes to the log.
func gatherStrangers(newest func(most int) ([]strangerreport.Report, error)) *gatheredStrangers {
	if newest == nil {
		return &gatheredStrangers{Absent: noStrangers}
	}
	reports, err := newest(MaxStrangerReports)
	if err != nil {
		return &gatheredStrangers{Absent: "the strangers' reports could not be read: " + err.Error()}
	}
	if len(reports) > MaxStrangerReports {
		reports = reports[len(reports)-MaxStrangerReports:]
	}
	gathered := &gatheredStrangers{Reports: make([]gatheredStranger, 0, len(reports))}
	for _, each := range reports {
		gathered.Reports = append(gathered.Reports, gatheredStranger{
			KeptAtMs: each.ReceivedAtMs, Code: each.Code, Message: each.Message, Page: each.Page,
			Version: each.Version, Trace: each.Trace,
		})
	}
	return gathered
}

// strangers are the kept reports as Render takes them; nil for a report kept from before they were
// gathered.
func (gathered *gatheredStrangers) strangers() *Strangers {
	if gathered == nil {
		return nil
	}
	kept := &Strangers{Absent: gathered.Absent}
	for _, each := range gathered.Reports {
		kept.Reports = append(kept.Reports, strangerreport.Report{
			ReceivedAtMs: each.KeptAtMs, Code: each.Code, Message: each.Message, Page: each.Page,
			Version: each.Version, Trace: each.Trace,
		})
	}
	return kept
}

// strangerModel is a stranger's report, its words made safe.
type strangerModel struct {
	at                    time.Time
	code, version         string
	message, page, traced text
}

// strangersModel are the strangers' reports made safe, or why there are none.
type strangersModel struct {
	reports []strangerModel
	absent  text
}

func (builder *builder) strangers(kept *Strangers) *strangersModel {
	if kept == nil {
		return nil
	}
	built := &strangersModel{absent: builder.freeText(kept.Absent)}
	for _, each := range kept.Reports {
		built.reports = append(built.reports, strangerModel{
			at: time.UnixMilli(each.ReceivedAtMs).UTC(), code: each.Code, version: each.Version,
			message: builder.freeText(each.Message), page: builder.freeText(each.Page),
			traced: builder.freeText(strangerreport.TraceText(each.Trace)),
		})
	}
	return built
}

// strangersSection lists the strangers' reports as the page's own failures are listed, an indented
// code block of a line each, escaped, so no word a stranger wrote is read as Markdown, HTML or a
// link; it says their sender is not known, and says so when there are none. A report kept from
// before strangers' reports were gathered has no section.
func (built *model) strangersSection(out *strings.Builder) {
	kept := built.strangers
	if kept == nil {
		return
	}
	writeLines(out, "## Strangers' reports", "",
		"Their sender is "+strangerreport.Sender+". Nothing in them is a fact.", "")
	if absent := kept.absent.read(built.options); absent != "" {
		writeLines(out, "*None: "+escape(oneLine(absent))+".*", "")
		return
	}
	if len(kept.reports) == 0 {
		writeLines(out, "*None kept.*", "")
		return
	}
	writeLines(out, fmt.Sprintf("The last %d the core kept, oldest first: time, code, page, version, message.",
		len(kept.reports)), "")
	for _, each := range kept.reports {
		line := each.at.UTC().Format(lineTime) + " " + orDash(oneWord(each.code)) + " " +
			oneLine(each.page.read(built.options)) + " " + orDash(oneLine(each.version)) + " " +
			oneLine(each.message.read(built.options))
		if traced := oneLine(each.traced.read(built.options)); traced != "" {
			line += " (trace: " + traced + ")"
		}
		writeLines(out, "    "+escape(strings.TrimRight(line, " ")))
	}
	writeLines(out, "")
}
