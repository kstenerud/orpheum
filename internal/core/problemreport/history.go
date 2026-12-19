// SPDX-License-Identifier: AGPL-3.0-or-later

package problemreport

import (
	"fmt"
	"strings"
)

// Moment is one moment of the player's recent history, as the page keeps it in memory and sends
// with a report made from the player (D761 §2): a chunk it loaded, a step of its quality, or its
// video waiting or playing again, each with how long before the report it was and how much it had
// loaded ahead of where it played. A slow link's report needed the owner's reading of the log, where
// the player's own account was missing; this is that account, in numbers, ids and its own words.
type Moment struct {
	// AgoMs is how long before the report it was; AheadMs how much the player had loaded ahead of
	// where it played then.
	AgoMs, AheadMs int64
	// Kind is chunk, switch, waiting or playing.
	Kind string
	// Track is a chunk's: picture or sound.
	Track string
	// Rung is a picture chunk's quality, or the one a switch went to, by its index on the ladder, the
	// lowest 0.
	Rung int64
	// Bytes is how much a chunk was, and FetchMs how long its load took.
	Bytes, FetchMs int64
	// MadeWaitMs is how long a chunk the core answered 425 for, being made, was waited for from its
	// first 425 to its load (D625 §2); 0 for a chunk that met none.
	MadeWaitMs int64
	// LinkKbps is the player's estimate of the link as it switched, 0 where it had none.
	LinkKbps int64
	// Why is a switch's reason in the player's words: free text, scrubbed.
	Why string
}

// MaxPlayerHistory is how many of the player's moments a report holds, the newest: as many as the
// page keeps in its ten minutes.
const MaxPlayerHistory = 600

// gatheredMoment is a Moment as a report's gathering keeps it.
type gatheredMoment struct {
	AgoMs      int64  `json:"agoMs"`
	AheadMs    int64  `json:"aheadMs"`
	Kind       string `json:"kind"`
	Track      string `json:"track,omitempty"`
	Rung       int64  `json:"rung"`
	Bytes      int64  `json:"bytes,omitempty"`
	FetchMs    int64  `json:"fetchMs,omitempty"`
	MadeWaitMs int64  `json:"madeWaitMs,omitempty"`
	LinkKbps   int64  `json:"linkKbps,omitempty"`
	Why        string `json:"why,omitempty"`
}

// gatherHistory is the player's history as a report keeps it, its newest MaxPlayerHistory.
func gatherHistory(history []Moment) []gatheredMoment {
	if len(history) > MaxPlayerHistory {
		history = history[len(history)-MaxPlayerHistory:]
	}
	gathered := make([]gatheredMoment, 0, len(history))
	for _, each := range history {
		gathered = append(gathered, gatheredMoment(each))
	}
	return gathered
}

// historyOf is the kept history as a report takes it.
func historyOf(gathered []gatheredMoment) []Moment {
	history := make([]Moment, 0, len(gathered))
	for _, each := range gathered {
		history = append(history, Moment(each))
	}
	return history
}

// momentModel is one of the player's moments, its words made safe.
type momentModel struct {
	moment Moment
	why    text
}

// routeText is how a film's chunks came to the page, by the name the page gave it (D761 §6), in
// words; a name it does not know, as a word.
func routeText(route string) string {
	switch route {
	case "http":
		return "direct, over HTTP"
	case "lan":
		return "direct, over WebRTC on the household's network"
	case "internet":
		return "direct, over WebRTC across the internet"
	case "householdRelay":
		return "through the household's relay"
	case "paidRelay":
		return "through the paid relay"
	case "relay":
		return "through a relay the page could not tell"
	default:
		return oneWord(route)
	}
}

// historySection lists the player's recent history as an indented code block, one moment a line, so
// no word of the player's is read as Markdown, HTML or a link, oldest first, each starting with how
// long before the report it was.
func (built *model) historySection(out *strings.Builder) {
	if len(built.history) == 0 {
		return
	}
	writeLines(out, "### The player's last ten minutes", "",
		fmt.Sprintf("Its last %d moments before the report, oldest first: each chunk it loaded, each "+
			"step of its quality, and its video waiting and playing again.", len(built.history)), "")
	for _, each := range built.history {
		writeLines(out, "    "+escape(oneLine(built.momentLine(each))))
	}
	writeLines(out, "")
}

// momentLine is a moment in a line: "-12.3 s, 8.2 s ahead: picture chunk at rung 2, ...".
func (built *model) momentLine(each momentModel) string {
	moment := each.moment
	line := fmt.Sprintf("%s, %s ahead: ", seconds(-moment.AgoMs), seconds(moment.AheadMs))
	switch moment.Kind {
	case "chunk":
		line += oneWord(moment.Track) + " chunk"
		if moment.Track != "sound" {
			line += fmt.Sprintf(" at rung %d", moment.Rung)
		}
		line += fmt.Sprintf(", %d bytes in %d ms", moment.Bytes, moment.FetchMs)
		if moment.FetchMs > 0 {
			line += fmt.Sprintf(" (%d kb/s)", moment.Bytes*8/moment.FetchMs)
		}
		if moment.MadeWaitMs > 0 {
			line += fmt.Sprintf(", after %d ms being made", moment.MadeWaitMs)
		}
	case "switch":
		line += fmt.Sprintf("switched to rung %d", moment.Rung)
		if moment.LinkKbps > 0 {
			line += fmt.Sprintf(", the link %d kb/s", moment.LinkKbps)
		}
		if why := each.why.read(built.options); why != "" {
			line += ": " + why
		}
	default:
		line += oneWord(moment.Kind)
	}
	return line
}

// seconds is milliseconds as seconds, to the tenth: "-12.3 s".
func seconds(ms int64) string {
	return fmt.Sprintf("%.1f s", float64(ms)/1000)
}
