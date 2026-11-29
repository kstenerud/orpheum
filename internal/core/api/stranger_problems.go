// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"net/http"
	"regexp"
	"slices"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"github.com/danielgtaylor/huma/v2"

	"github.com/kstenerud/orpheum/internal/core/clientnet"
	"github.com/kstenerud/orpheum/internal/platform/bounded"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
	"github.com/kstenerud/orpheum/internal/platform/tokenbucket"
	"github.com/kstenerud/orpheum/pkg/strictjson"
)

// strangerProblemsPath is where a page with no grant reports a failure (D590 §3).
const strangerProblemsPath = "/client-problems/stranger"

// The bounds of a stranger's report (D590 §3).

// strangerBodyMost is the longest body taken, refused past it before it is read as JSON.
const strangerBodyMost = 2048

// strangerMessageMost is the longest message, in characters: too short to hold an instruction to
// an agent that reads the log.
const strangerMessageMost = 120

// strangerTraceMost is the most entries of a trace.
const strangerTraceMost = 10

// The limits strangers are answered under (D590 §3): one shared by every sender, and one for each
// site (clientnet.SiteOf: an IPv4 address, an IPv6 /48) beside it.

// strangersPerSecond are the reports taken from all strangers together.
const strangersPerSecond = 0.5

// strangerSitePerSecond are the reports taken from one site: one in 30 s.
const strangerSitePerSecond = 1.0 / 30

// strangerSitesMost are the sites held at once; past it a new site's report is dropped, as the
// sign-in limiter refuses rather than forgets a count to make room.
const strangerSitesMost = 10_000

// strangerSitesSweptEvery is how often the sites whose limit has filled again are forgotten.
const strangerSitesSweptEvery = time.Minute

// strangerReportsKept are the reports kept, the newest: a store of their own, apart from a
// signed-in page's, so that no flood of them pushes anything else out.
const strangerReportsKept = 50

// strangerDropsLoggedEvery is the period whose dropped reports are logged as one line.
const strangerDropsLoggedEvery = time.Minute

// strangerSender is what the log says of a stranger's every line: who sent it is not known.
const strangerSender = "not known: a page with no sign-in, possibly an attack or spam"

// StrangerProblemBody is a failure a page with no grant met (the sign-in page, setup, any page
// before sign-in), taken as a stranger's (D590 §3): only these fields, each in its form.
type StrangerProblemBody struct {
	Code    string           `doc:"The failure's code: one of the API's error codes, or unknown"               json:"code"`                                                  //nolint:lll // one struct tag
	Message string           `doc:"What failed, in the page's own words, one line"                             json:"message,omitempty" maxLength:"120" required:"false"`    //nolint:lll // one struct tag
	Page    string           `doc:"The page's path, one of the client's routes"                                json:"page"              maxLength:"200"`                     //nolint:lll // one struct tag
	Version string           `doc:"The client's release: v1.2.3"                                               json:"version,omitempty" maxLength:"40"  required:"false"`    //nolint:lll // one struct tag
	Trace   []TraceEntryBody `doc:"The failure's stack trace, the client's own scripts' entries, the innermost first" json:"trace,omitempty" maxItems:"10" required:"false"` //nolint:lll // one struct tag
}

// StrangerProblemInput is a stranger's report. Every answer to it is the same empty one, whether it
// was kept, dropped or refused (D590 §3), so a sender learns nothing of the limits by probing them.
type StrangerProblemInput struct {
	Body StrangerProblemBody
	ClientFacts
}

// StrangerReport is a stranger's report as kept (D590 §3), its sender not known.
type StrangerReport struct {
	At                           time.Time
	Code, Message, Page, Version string
	Trace                        []TraceEntryBody
}

// strangerVersionForm is a release's version.
var strangerVersionForm = regexp.MustCompile(`^v\d{1,4}\.\d{1,4}\.\d{1,4}$`)

// strangerRoute is the client's routes, each a path's whole form: web/apps/web/src/router.ts's
// shapes, its welcome steps' and settings pages' as one form each.
// TestStrangerRoutes_AreTheClientsRoutes keeps them in step with it.
var strangerRoute = regexp.MustCompile(strings.Join(strangerRouteForms(), "|"))

// strangerRouteForms are strangerRoute's forms, a route's whole path each.
func strangerRouteForms() []string {
	return []string{
		`^/$`, `^/films/?$`, `^/series/?$`, `^/titles/([1-9]\d{0,15})$`, `^/series/([1-9]\d{0,15})$`,
		`^/play/([1-9]\d{0,15})$`, `^/browse/?$`, `^/identify/?$`, `^/libraries/?$`, `^/libraries/new/?$`,
		`^/libraries/([1-9]\d{0,15})/?$`, `^/libraries/([1-9]\d{0,15})/files$`, `^/about/?$`,
		`^/welcome/?$`, `^/welcome/[a-z]+(-[a-z]+)*/?$`, `^/settings/?$`, `^/settings/[a-z]+(-[a-z]+)*/?$`,
		`^/jobs/?$`, `^/failed-files/?$`, `^/system/?$`, `^/network/?$`, `^/remote-access/?$`, `^/update/?$`,
		`^/needs-attention/?$`, `^/users/?$`, `^/users/([1-9]\d{0,15})$`, `^/people/([1-9]\d{0,15})$`,
		`^/account/?$`, `^/this-device/?$`, `^/this-device/sound-timing/?$`, `^/register/?$`,
		`^/together/?$`, `^/watch-together/?$`, `^/casting/?$`, `^/cast-ready/?$`, `^/ui-gallery/?$`,
	}
}

// isClientRoute is whether path is one of the client's routes.
func isClientRoute(path string) bool {
	return strangerRoute.MatchString(path)
}

// isStrangerCode is whether code is one a stranger's failure may carry: the API's own, or unknown for
// a failure that carries none.
func isStrangerCode(code string) bool {
	return code == "unknown" || slices.Contains(codes(), Code(code))
}

// The fields a stranger's report may hold, and a trace's entry; any other drops the report, or the
// entry. Their names are the bodies' JSON names.
const (
	fieldCode = "code"
	fieldPage = "page"
)

// strangerFields are the fields a stranger's report may hold.
func strangerFields() []string {
	return []string{fieldCode, logKeyClientMessage, fieldPage, "version", logKeyTrace}
}

// traceEntryFields are the fields a trace's entry may hold.
func traceEntryFields() []string { return []string{"function", "file", "line", "column"} }

// strangerReportOf is the report body holds, its trace's entries not of a trace entry's form dropped,
// or false when the report breaks one of D590 §3's rules: body is at most strangerBodyMost bytes.
func strangerReportOf(body []byte) (StrangerProblemBody, bool) {
	var fields map[string]any
	if strictjson.Unmarshal(body, &fields) != nil || !hasOnly(fields, strangerFields()) {
		return StrangerProblemBody{}, false
	}
	var report StrangerProblemBody
	if strictjson.Unmarshal(body, &report) != nil {
		return StrangerProblemBody{}, false
	}
	isTaken := isStrangerCode(report.Code) &&
		utf8.RuneCountInString(report.Message) <= strangerMessageMost && isPlainText(report.Message) &&
		isClientRoute(report.Page) &&
		(report.Version == "" || strangerVersionForm.MatchString(report.Version)) &&
		len(report.Trace) <= strangerTraceMost
	if !isTaken {
		return StrangerProblemBody{}, false
	}
	entries, isList := fields[logKeyTrace].([]any)
	if !isList && len(report.Trace) > 0 {
		return StrangerProblemBody{}, false
	}
	report.Trace = traceEntriesKept(report.Trace, entries)
	return report, true
}

// traceEntriesKept are the entries of trace that have a trace entry's form and no field beside
// its own: asSent is the same list as the body held it, which shows a field the type drops.
func traceEntriesKept(trace []TraceEntryBody, asSent []any) []TraceEntryBody {
	kept := make([]TraceEntryBody, 0, len(trace))
	for index, entry := range trace {
		entryFields, isObject := asSent[index].(map[string]any)
		if isObject && hasOnly(entryFields, traceEntryFields()) && isTraceEntry(entry) {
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

// strangers holds what is taken from strangers and what is dropped (D590 §3): the limit shared by
// all of them, each site's beside it, the reports kept, and the count dropped this period. Its zero
// value is ready. Safe for concurrent use.
type strangers struct {
	mutex sync.Mutex
	// Guarded by mutex: everyone is the shared limit, made at the first report; bySite each site's,
	// swept at sweptAt; kept the reports kept, the oldest first; dropped those dropped since the
	// period's line was last due, and isDropLineDue whether one waits on its period.
	everyone      *tokenbucket.Bucket
	bySite        map[string]*tokenbucket.Bucket
	sweptAt       time.Time
	kept          []StrangerReport
	dropped       int64
	isDropLineDue bool
}

// isTaken is whether a report from site at now is within both limits, taking from each when it is.
// A site's limit is looked at first, so one site's flood takes nothing from the others'.
func (held *strangers) isTaken(site string, now time.Time) bool {
	held.mutex.Lock()
	defer held.mutex.Unlock()
	held.sweep(now)
	bucket, isHeld := held.bySite[site]
	if !isHeld {
		if len(held.bySite) >= strangerSitesMost {
			return false
		}
		bucket = tokenbucket.New(strangerSitePerSecond, now)
		held.bySite[site] = bucket
	}
	if held.everyone == nil {
		held.everyone = tokenbucket.New(strangersPerSecond, now)
	}
	if !bucket.TakeIfHeld(1, now) {
		return false
	}
	return held.everyone.TakeIfHeld(1, now)
}

// sweep forgets each site whose limit has filled again, at most once a strangerSitesSweptEvery: a
// site's limit holds a single report, so one ready is full. The caller holds the mutex.
func (held *strangers) sweep(now time.Time) {
	if held.bySite == nil {
		held.bySite = map[string]*tokenbucket.Bucket{}
	}
	if now.Sub(held.sweptAt) < strangerSitesSweptEvery {
		return
	}
	held.sweptAt = now
	for site, bucket := range held.bySite {
		if !bucket.ReadyAt(now).After(now) {
			delete(held.bySite, site)
		}
	}
}

// keep keeps report, the oldest dropped past strangerReportsKept.
func (held *strangers) keep(report StrangerReport) {
	held.mutex.Lock()
	defer held.mutex.Unlock()
	held.kept = append(held.kept, report)
	if len(held.kept) > strangerReportsKept {
		held.kept = slices.Delete(held.kept, 0, len(held.kept)-strangerReportsKept)
	}
}

// reports are the reports kept, the oldest first.
func (held *strangers) reports() []StrangerReport {
	held.mutex.Lock()
	defer held.mutex.Unlock()
	return slices.Clone(held.kept)
}

// drop counts a report dropped, and says whether it is the period's first, whose caller has its line
// logged at the period's end (logDrops).
func (held *strangers) drop() (isFirst bool) {
	held.mutex.Lock()
	defer held.mutex.Unlock()
	held.dropped++
	isFirst = !held.isDropLineDue
	held.isDropLineDue = true
	return isFirst
}

// takeDropped is the count dropped this period, which starts the next.
func (held *strangers) takeDropped() int64 {
	held.mutex.Lock()
	defer held.mutex.Unlock()
	dropped := held.dropped
	held.dropped, held.isDropLineDue = 0, false
	return dropped
}

// StrangerReports are the reports kept from pages with no grant (D590 §3), the oldest first: their
// senders are not known, and nothing an admin is told of or shown a count of comes from them.
func (server *Server) StrangerReports() []StrangerReport {
	return server.strangers.reports()
}

func (server *Server) registerStrangerProblems() {
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "reportStrangerProblem", Method: http.MethodPost, Path: strangerProblemsPath,
		Summary:       "A failure a page with no sign-in met, for the server's log as a stranger's (D590 §3)",
		Tags:          []string{tagPlayback},
		DefaultStatus: http.StatusNoContent,
		Extensions:    callableBy(capabilityNone),
		Middlewares:   huma.Middlewares{server.screenStrangerReport},
	}, server.reportStrangerProblem)
}

// screenStrangerReport answers a stranger's report that is dropped or refused here, with the same
// empty answer a kept one gets: one past strangerBodyMost before it is read as JSON, one past a limit,
// and one that breaks a rule of D590 §3. Only a report that keeps every rule goes on to be decoded
// and kept, as the report it took, so nothing the API's own decoding would refuse answers otherwise.
func (server *Server) screenStrangerReport(ctx huma.Context, next func(huma.Context)) {
	dependencies := server.dependencies.Load()
	if dependencies == nil {
		ctx.SetStatus(http.StatusNoContent)
		return
	}
	if screened, isTaken := server.screened(ctx, dependencies.Clock.Now()); isTaken {
		next(screenedBody{humaContext: ctx, body: bytes.NewReader(screened)})
		return
	}
	if server.strangers.drop() {
		go server.logDrops(context.WithoutCancel(ctx.Context()), dependencies)
	}
	ctx.SetStatus(http.StatusNoContent)
}

// screened is the report ctx's body holds as JSON again, its trace's entries not of the form dropped,
// or false when it is dropped: past strangerBodyMost, past a limit at now, or breaking a rule.
func (server *Server) screened(ctx huma.Context, now time.Time) ([]byte, bool) {
	body, err := bounded.ReadAll(ctx.BodyReader(), strangerBodyMost)
	if err != nil {
		return nil, false
	}
	site := clientnet.SiteOf(remoteHost(ctx.RemoteAddr()))
	if site == "" || !server.strangers.isTaken(site, now) {
		return nil, false
	}
	report, isTaken := strangerReportOf(body)
	if !isTaken {
		return nil, false
	}
	screened, err := json.Marshal(report)
	return screened, err == nil
}

// logDrops logs, at the end of the period a drop started, how many reports were dropped in it.
func (server *Server) logDrops(ctx context.Context, dependencies *Dependencies) {
	timer := dependencies.Clock.NewTimer(strangerDropsLoggedEvery)
	<-timer.C()
	server.logger.InfoContext(ctx, "reports from pages with no sign-in were dropped",
		slogx.EventKey, "strangerReportsDropped", "dropped", server.strangers.takeDropped(),
		"period", strangerDropsLoggedEvery.String(), "sender", strangerSender)
}

// screenedBody is a request whose body screenStrangerReport has read: the report it took, its trace's
// entries not of a trace entry's form dropped, as JSON again.
type screenedBody struct {
	humaContext

	body io.Reader
}

// BodyReader is the body screenStrangerReport read.
func (screened screenedBody) BodyReader() io.Reader { return screened.body }

// Header is the request's header, its Content-Type JSON: the body was read as JSON already.
func (screened screenedBody) Header(name string) string {
	if http.CanonicalHeaderKey(name) == "Content-Type" {
		return screenedType
	}
	return screened.humaContext.Header(name)
}

// humaContext is huma's request, by a name whose embedding leaves its Context method promoted.
type humaContext = huma.Context

// screenedType is a screened body's type.
const screenedType = "application/json"

// remoteHost is a remote address's host, without its port.
func remoteHost(address string) string {
	host, _, found := strings.Cut(strings.TrimPrefix(address, "["), "]:")
	if found {
		return host
	}
	host, _, _ = strings.Cut(address, ":")
	return host
}

func (server *Server) reportStrangerProblem(ctx context.Context, input *StrangerProblemInput) (*struct{}, error) {
	dependencies, err := server.readyDependencies()
	if err != nil {
		return &struct{}{}, nil //nolint:nilerr // a stranger is answered the same whatever came of it (D590 §3)
	}
	report := input.Body
	kept := StrangerReport{
		At: dependencies.Clock.Now(), Code: report.Code, Message: report.Message, Page: report.Page,
		Version: report.Version, Trace: report.Trace,
	}
	server.strangers.keep(kept)
	attributes := []any{
		slogx.EventKey, "strangerPageFailed", "sender", strangerSender, fieldPage, kept.Page, fieldCode, kept.Code,
	}
	if kept.Message != "" {
		attributes = append(attributes, logKeyClientMessage, kept.Message)
	}
	if kept.Version != "" {
		attributes = append(attributes, "version", kept.Version)
	}
	if len(kept.Trace) > 0 {
		attributes = append(attributes, logKeyTrace, traceText(kept.Trace))
	}
	server.logger.InfoContext(ctx, "a page with no sign-in reported a failure, its sender not known", attributes...)
	return &struct{}{}, nil
}
