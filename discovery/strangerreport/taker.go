// SPDX-License-Identifier: AGPL-3.0-or-later

package strangerreport

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"log/slog"
	"os"
	"regexp"
	"slices"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"github.com/kstenerud/orpheum/pkg/atomics"
	"github.com/kstenerud/orpheum/pkg/guard"
	"github.com/kstenerud/orpheum/pkg/strictjson"
	"github.com/kstenerud/orpheum/pkg/tokenbucket"
)

// The bounds of a stranger's report (D590 §3).

// BodyMost is the longest body taken, dropped past it before it is read as JSON. A caller reads at
// most a byte more than it, and hands Take what it read.
const BodyMost = 2048

// MessageMost is the longest message, in characters: too short to hold an instruction to an agent
// that reads the log.
const MessageMost = 120

// TraceMost is the most entries of a trace.
const TraceMost = 10

// unknownCode is the code of a failure that carries none, taken whatever the caller's codes.
const unknownCode = "unknown"

// The limits strangers are answered under (D590 §3): one shared by every sender, and one for each
// site (an IPv4 address, an IPv6 /48, as the caller names it) beside it.

// everyonePerSecond are the reports taken from all strangers together.
const everyonePerSecond = 0.5

// sitePerSecond are the reports taken from one site: one in 30 s.
const sitePerSecond = 1.0 / 30

// sitesMost are the sites held at once; past it a new site's report is dropped, as a sign-in
// limiter refuses rather than forgets a count to make room.
const sitesMost = 10_000

// sitesSweptEvery is how often the sites whose limit has filled again are forgotten.
const sitesSweptEvery = time.Minute

// The capped file a taker keeps its reports in (D591 §2): a store of their own, apart from a
// signed-in page's and from the server's log, so that no flood of them pushes anything else out.

// CurrentFile is the file of the newest reports, one JSON line each, and PreviousFile what it held
// before it last reached FileMost: the only two files a taker writes.
const (
	CurrentFile  = "stranger-reports.jsonl"
	PreviousFile = "stranger-reports.previous.jsonl"
)

// FileMost is the most bytes the current file holds: a line that would take it past starts it again,
// what it held becoming the previous file's, the previous file's discarded.
const FileMost = 1 << 20

// fileMode is the files' mode: only the server's user reads them.
const fileMode = 0o600

// PeriodLogged is the period whose reports, kept and dropped, are logged as one line.
const PeriodLogged = time.Minute

// Sender is what the log says of a stranger's every line: who sent it is not known.
const Sender = "not known: a page with no sign-in, possibly an attack or spam"

// eventKey is the log's key for a line's event: the module's slogx.EventKey, which this public
// package cannot import.
const eventKey = "logEvent"

// The fields a stranger's report may hold, and a trace's entry: their JSON names. Any other drops the
// report, or the entry.
const (
	fieldCode    = "code"
	fieldMessage = "message"
	fieldPage    = "page"
	fieldVersion = "version"
	fieldTrace   = "trace"
)

// ErrNoClock is a Config with no clock.
var ErrNoClock = errors.New("a stranger's report taker needs a clock")

// ErrNoFolder is a Config with no folder.
var ErrNoFolder = errors.New("a stranger's report taker needs a folder")

// Report is a stranger's report as kept (D590 §3), its sender not known.
type Report struct {
	// ReceivedAtMs is when the taker received it, Unix ms.
	ReceivedAtMs int64        `json:"receivedAtMs"`
	Code         string       `json:"code"`
	Message      string       `json:"message,omitempty"`
	Page         string       `json:"page"`
	Version      string       `json:"version,omitempty"`
	Trace        []TraceEntry `json:"trace,omitempty"`
}

// UnmarshalJSON reads a report as it is kept, or as a taker before D786 kept it, its time then at,
// a date string (D786 §4, D783 §7): what is written next keeps receivedAtMs alone. The older reading
// goes after one release.
func (report *Report) UnmarshalJSON(data []byte) error {
	type written Report
	var read struct {
		written
		// Older name: read once from a file written before D786; it goes after one release.
		At *time.Time `json:"at"`
	}
	if err := strictjson.Unmarshal(data, &read); err != nil {
		return fmt.Errorf("read a stranger's report: %w", err)
	}
	*report = Report(read.written)
	var olderMs *int64
	if read.At != nil {
		atMs := read.At.UnixMilli()
		olderMs = &atMs
	}
	report.ReceivedAtMs = strictjson.WrittenOrOlder(report.ReceivedAtMs, olderMs)
	return nil
}

// body is a report as a sender writes it: only these fields, each in its form.
type body struct {
	Code    string       `json:"code"`
	Message string       `json:"message"`
	Page    string       `json:"page"`
	Version string       `json:"version"`
	Trace   []TraceEntry `json:"trace"`
}

// Config is what a Taker is made with: the server's clock, its log, its folder, and what its client
// is.
type Config struct {
	// Now is the time, and Wait a wait of the time given on the same clock, for the period's line.
	Now  func() time.Time
	Wait func(time.Duration) <-chan time.Time
	// Logger is the server's log, which holds the period's line and never a report.
	Logger *slog.Logger
	// Folder is the server's own folder for the reports' files (CurrentFile, PreviousFile), held open
	// for the taker's life: the caller closes it after.
	Folder *os.Root
	// Routes are the client's routes the server serves, each a regular expression of a page's whole
	// path (^/films/?$): a report naming any other page is dropped.
	Routes []string
	// Codes are the failures' codes the server's API answers with; unknown is taken beside them.
	Codes []string
}

// Taker takes strangers' reports (D590 §3, D591 §1): the one implementation every server that takes
// them uses. Safe for concurrent use.
type Taker struct {
	now    func() time.Time
	wait   func(time.Duration) <-chan time.Time
	logger *slog.Logger
	folder *os.Root
	route  *regexp.Regexp
	codes  []string

	mutex sync.Mutex
	// Guarded by mutex, which a write to the files holds too: everyone is the shared limit; bySite
	// each site's, swept at sweptAt; counts those taken since the period's line was last due, and
	// isLineDue whether one waits on its period.
	everyone  *tokenbucket.Bucket
	bySite    map[string]*tokenbucket.Bucket
	sweptAt   time.Time
	counts    counts
	isLineDue bool
}

// counts are a period's reports: kept, dropped, and kept but not written, the files refusing them.
type counts struct {
	kept, dropped, unwritten int64
}

// New is a Taker made with config, or an error when a route is no regular expression.
func New(config Config) (*Taker, error) {
	if config.Now == nil || config.Wait == nil {
		return nil, ErrNoClock
	}
	if config.Folder == nil {
		return nil, ErrNoFolder
	}
	route, err := regexp.Compile(strings.Join(config.Routes, "|"))
	if err != nil {
		return nil, fmt.Errorf("the client's routes: %w", err)
	}
	logger := config.Logger
	if logger == nil {
		logger = slog.New(slog.DiscardHandler)
	}
	return &Taker{
		now: config.Now, wait: config.Wait, logger: logger, folder: config.Folder, route: route,
		codes:  slices.Clone(config.Codes),
		bySite: map[string]*tokenbucket.Bucket{},
	}, nil
}

// Take takes body, a report from site (an IPv4 address, an IPv6 /48; empty when not known): kept when
// it is within BodyMost, within both limits and keeps every rule of D590 §3, its trace's entries not
// of a trace entry's form dropped, as a line of the current file; dropped otherwise; counted either
// way, for the period's line. It answers nothing, so that a caller answers every sender the same,
// whatever came of the report; ctx is the request's, for the log.
func (taker *Taker) Take(ctx context.Context, site string, body []byte) {
	now := taker.now()
	report, isTaken := taker.reportOf(site, body, now)
	var outcome counts
	switch {
	case !isTaken:
		outcome.dropped = 1
	case taker.write(report) != nil:
		outcome.unwritten = 1
	default:
		outcome.kept = 1
	}
	if taker.count(outcome) {
		counting := context.WithoutCancel(ctx)
		guard.Go(counting, taker.logger, "strangerReportCounts", func() { taker.logCounts(counting) })
	}
}

// reportOf is the report body holds, from site at now, or false when it is dropped: past BodyMost
// (looked at first, so it takes nothing of a limit), from no site, past a limit, or breaking a rule.
func (taker *Taker) reportOf(site string, body []byte, now time.Time) (Report, bool) {
	if len(body) > BodyMost || site == "" || !taker.isWithinLimits(site, now) {
		return Report{}, false
	}
	sent, isTaken := taker.bodyOf(body)
	if !isTaken {
		return Report{}, false
	}
	return Report{
		ReceivedAtMs: now.UnixMilli(), Code: sent.Code, Message: sent.Message, Page: sent.Page,
		Version: sent.Version, Trace: sent.Trace,
	}, true
}

// versionForm is a release's version.
var versionForm = regexp.MustCompile(`^v\d{1,4}\.\d{1,4}\.\d{1,4}$`)

// bodyOf is the report body holds, its trace's entries not of a trace entry's form dropped, or false
// when the report breaks one of D590 §3's rules.
func (taker *Taker) bodyOf(sentBody []byte) (body, bool) {
	var fields map[string]any
	if strictjson.Unmarshal(sentBody, &fields) != nil ||
		!hasOnly(fields, []string{fieldCode, fieldMessage, fieldPage, fieldVersion, fieldTrace}) {
		return body{}, false
	}
	var sent body
	if strictjson.Unmarshal(sentBody, &sent) != nil {
		return body{}, false
	}
	isTaken := taker.isCode(sent.Code) &&
		utf8.RuneCountInString(sent.Message) <= MessageMost && IsPlainText(sent.Message) &&
		taker.route.MatchString(sent.Page) &&
		(sent.Version == "" || versionForm.MatchString(sent.Version)) &&
		len(sent.Trace) <= TraceMost
	if !isTaken {
		return body{}, false
	}
	entries, isList := fields[fieldTrace].([]any)
	if !isList && len(sent.Trace) > 0 {
		return body{}, false
	}
	sent.Trace = traceEntriesKept(sent.Trace, entries)
	return sent, true
}

// isCode is whether code is one a stranger's failure may carry: the caller's, or unknown for a
// failure that carries none.
func (taker *Taker) isCode(code string) bool {
	return code == unknownCode || slices.Contains(taker.codes, code)
}

// traceEntriesKept are the entries of trace that have a trace entry's form and no field beside
// its own: asSent is the same list as the body held it, which shows a field the type drops.
func traceEntriesKept(trace []TraceEntry, asSent []any) []TraceEntry {
	kept := make([]TraceEntry, 0, len(trace))
	for index, entry := range trace {
		entryFields, isObject := asSent[index].(map[string]any)
		if isObject && hasOnly(entryFields, []string{"function", "file", "line", "column"}) && IsTraceEntry(entry) {
			kept = append(kept, entry)
		}
	}
	return kept
}

// hasOnly is whether every key of fields is one of names.
func hasOnly(fields map[string]any, names []string) bool {
	for key := range fields {
		if !slices.Contains(names, key) {
			return false
		}
	}
	return true
}

// isWithinLimits is whether a report from site at now is within both limits, taking from each when
// it is. A site's limit is looked at first, so one site's flood takes nothing from the others'.
func (taker *Taker) isWithinLimits(site string, now time.Time) bool {
	taker.mutex.Lock()
	defer taker.mutex.Unlock()
	taker.sweep(now)
	bucket, isHeld := taker.bySite[site]
	if !isHeld {
		if len(taker.bySite) >= sitesMost {
			return false
		}
		bucket = tokenbucket.New(sitePerSecond, now)
		taker.bySite[site] = bucket
	}
	if taker.everyone == nil {
		taker.everyone = tokenbucket.New(everyonePerSecond, now)
	}
	if !bucket.TakeIfHeld(1, now) {
		return false
	}
	return taker.everyone.TakeIfHeld(1, now)
}

// sweep forgets each site whose limit has filled again, at most once a sitesSweptEvery: a site's
// limit holds a single report, so one ready is full. The caller holds the mutex.
func (taker *Taker) sweep(now time.Time) {
	if now.Sub(taker.sweptAt) < sitesSweptEvery {
		return
	}
	taker.sweptAt = now
	for site, bucket := range taker.bySite {
		if !bucket.ReadyAt(now).After(now) {
			delete(taker.bySite, site)
		}
	}
}

// write writes report as one line of the current file, in one write, the current file starting again
// first when the line would take it past FileMost (D591 §2).
func (taker *Taker) write(report Report) error {
	line, err := json.Marshal(report)
	if err != nil {
		return fmt.Errorf("a stranger's report: %w", err)
	}
	line = append(line, '\n')
	taker.mutex.Lock()
	defer taker.mutex.Unlock()
	err = taker.rotateFor(int64(len(line)))
	if err != nil {
		return err
	}
	file, err := taker.folder.OpenFile(CurrentFile, os.O_WRONLY|os.O_APPEND|os.O_CREATE, fileMode)
	if err != nil {
		return fmt.Errorf("open %s: %w", CurrentFile, err)
	}
	_, err = file.Write(line)
	return errors.Join(err, file.Close())
}

// rotateFor starts the current file again when a line of size would take it past FileMost: what it
// held becomes the previous file, which it replaces, so there are never more than two. The caller
// holds the mutex.
func (taker *Taker) rotateFor(size int64) error {
	info, err := taker.folder.Stat(CurrentFile)
	if errors.Is(err, fs.ErrNotExist) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("look at %s: %w", CurrentFile, err)
	}
	if info.Size()+size <= FileMost {
		return nil
	}
	held, err := taker.folder.ReadFile(CurrentFile)
	if err != nil {
		return fmt.Errorf("read %s: %w", CurrentFile, err)
	}
	if err = atomics.Replace(taker.folder, PreviousFile, held, fileMode); err != nil {
		return fmt.Errorf("keep %s as %s: %w", CurrentFile, PreviousFile, err)
	}
	if err = atomics.Replace(taker.folder, CurrentFile, nil, fileMode); err != nil {
		return fmt.Errorf("start %s again: %w", CurrentFile, err)
	}
	return nil
}

// Newest are the newest most reports kept, across both files, the oldest first: their senders are
// not known, and nothing an admin is told of or shown a count of comes from them. A line that is not
// a report, as a write cut short by a crash leaves, is passed over.
func (taker *Taker) Newest(most int) ([]Report, error) {
	taker.mutex.Lock()
	defer taker.mutex.Unlock()
	var reports []Report
	for _, name := range []string{PreviousFile, CurrentFile} {
		held, err := taker.folder.ReadFile(name)
		if errors.Is(err, fs.ErrNotExist) {
			continue
		}
		if err != nil {
			return nil, fmt.Errorf("read %s: %w", name, err)
		}
		for line := range bytes.Lines(held) {
			var report Report
			if strictjson.Unmarshal(line, &report) == nil {
				reports = append(reports, report)
			}
		}
	}
	return reports[max(0, len(reports)-most):], nil
}

// count counts outcome in the period, and says whether it is the period's first, whose caller has
// its line logged at the period's end (logCounts).
func (taker *Taker) count(outcome counts) (isFirst bool) {
	taker.mutex.Lock()
	defer taker.mutex.Unlock()
	taker.counts.kept += outcome.kept
	taker.counts.dropped += outcome.dropped
	taker.counts.unwritten += outcome.unwritten
	isFirst = !taker.isLineDue
	taker.isLineDue = true
	return isFirst
}

// takeCounts are the period's counts, which starts the next.
func (taker *Taker) takeCounts() counts {
	taker.mutex.Lock()
	defer taker.mutex.Unlock()
	taken := taker.counts
	taker.counts, taker.isLineDue = counts{}, false
	return taken
}

// logCounts logs, at the end of the period a report started, how many reports were kept, dropped
// and not written in it: the log's one line of them, which holds nothing a stranger wrote (D591 §2).
func (taker *Taker) logCounts(ctx context.Context) {
	<-taker.wait(PeriodLogged)
	taken := taker.takeCounts()
	taker.logger.InfoContext(ctx, "reports from pages with no sign-in were taken",
		eventKey, "strangerReportsTaken", "kept", taken.kept, "dropped", taken.dropped,
		"unwritten", taken.unwritten, "period", PeriodLogged.String(), "sender", Sender)
}
