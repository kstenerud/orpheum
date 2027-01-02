// SPDX-License-Identifier: AGPL-3.0-or-later

package problemreport

import (
	"context"
	"crypto/rand"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"math"
	"runtime"
	"strconv"
	"sync/atomic"
	"time"

	"github.com/kstenerud/orpheum/discovery/strangerreport"
	"github.com/kstenerud/orpheum/internal/core/library"
	"github.com/kstenerud/orpheum/internal/core/nodes"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/clock"
	"github.com/kstenerud/orpheum/internal/platform/host"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
	"github.com/kstenerud/orpheum/internal/store"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
	"github.com/kstenerud/orpheum/pkg/guard"
	"github.com/kstenerud/orpheum/pkg/strictjson"
)

// The keeper's bounds (D524 §3, §4).
const (
	// KeptFor is how long a report is kept: it deletes itself after.
	KeptFor = 60 * 24 * time.Hour
	// NodeAnswerWithin is how long a report waits for each node's recent log; one slower is absent.
	NodeAnswerWithin = 5 * time.Second
	// PerPersonPerHour is how many reports one person may make in an hour: a report holds a day's
	// log, and a person pressing the button again and again should not fill the database.
	PerPersonPerHour = 10
	// A report's own salt is saltBytes long.
	saltBytes = 16
	// EarlierLinesMost is the most lines a report takes from the core's recent log files from before
	// it last started, the newest of them: the lines before a crash or a restart, which its memory no
	// longer holds (D524 §3).
	EarlierLinesMost = nodeproto.RecentLogEarlierMost
)

// earlierCoreName is the name a report gives the core's lines from before it last started, listed
// before the core's own: a component of its own, so a reader sees where the restart falls. A node's
// are named so too (componentName).
const earlierCoreName = "core" + beforeItLastStarted

// beforeItLastStarted follows a component's name for its lines from before it last started.
const beforeItLastStarted = ", before it last started"

// ErrTooMany is a report its person may not make yet: they made PerPersonPerHour in the last hour.
var ErrTooMany = errors.New("problem report: too many in an hour")

// ErrNoReport is a report there is not, or no longer.
var ErrNoReport = errors.New("problem report: there is no such report")

// NodeLogs asks a node for its recent log: the core's byte socket client.
type NodeLogs interface {
	RecentLog(ctx context.Context, nodeID int64) (nodeproto.RecentLog, error)
}

// NodeConnections says how the core last heard from a node: the node service.
type NodeConnections interface {
	NodeConnection(ctx context.Context, nodeID int64) (nodes.Connection, time.Time)
}

// Parts are what a Keeper is made of.
type Parts struct {
	Database *store.Database
	Clock    clock.Clock
	// Version is the core's Orpheum version.
	Version string
	// Recent is the core process's own recent log; nil keeps none, which a report says.
	Recent      *slogx.Recent
	NodeLogs    NodeLogs
	Connections NodeConnections
	// House is the household's realm name now, empty for none.
	House func() string
	// FailedFiles is the admin's list of files that failed now, the newest first (D583 §5); nil
	// gathers none.
	FailedFiles func(ctx context.Context) ([]FailedFile, error)
	// Strangers are the newest most of the strangers' reports the core kept, the oldest first: its
	// taker's Newest (D590 §3, D591 §2); nil is a core with no taker, which a report says.
	Strangers func(most int) ([]strangerreport.Report, error)
	// Zone reads the core's time zone (proposals-2026-12-02 E3b); nil gathers none.
	Zone   ZoneReader
	Logger *slog.Logger
}

// Keeper makes a household's problem reports, keeps them as gathered for its admin alone, and
// renders each download (D524). Safe for concurrent use.
type Keeper struct {
	parts Parts
	// own are the household's own relay and discovery, asked beside the nodes once handed over.
	own atomic.Pointer[OwnServices]
	// textSalt tags the sent form of a text the keeper did not make, a filing report (SentText): one
	// salt for the process, so a text sent is the text shown until the server restarts (D920 §3).
	textSalt []byte
}

// NewKeeper is a keeper of parts.
func NewKeeper(parts Parts) *Keeper {
	return &Keeper{parts: parts, textSalt: NewSalt()}
}

// Request is what the person's device sends for a report.
type Request struct {
	// UserID is the person making it; DeviceID and DeviceName the device they make it from, 0 and
	// empty for none.
	UserID, DeviceID int64
	DeviceName       string
	// Words are their own; Page the path of the page they made it from.
	Words, Page string
	// Device are the device's facts, in its order.
	Device []Fact
	// Playback is the playback the report was made from, if any.
	Playback *PlaybackRequest
	// SoundOffset is the file the person says needs a sound offset and the one they set for
	// themselves, which the admin may make every person's (D537); nil for none.
	SoundOffset *SoundOffset
	// ClientFailures are the failures the page met in its load before the report, oldest first
	// (D590 §2); the newest MaxClientFailures are kept.
	ClientFailures []ClientFailure
	// DeviceNow is the device's clock as it sent the report, zero for a device that sent none
	// (proposals-2026-12-02 E3a).
	DeviceNow time.Time
}

// SoundOffset is a report's suggestion that a file needs a sound offset (D537): the file, and the
// offset in milliseconds, later when positive, as a device's is.
type SoundOffset struct {
	FileID, OffsetMs int64
}

// PlaybackRequest is the player's state as the device sends it; the keeper adds the file's shape.
type PlaybackRequest struct {
	PlaybackID, ItemID, FileID int64
	Position                   time.Duration
	Quality, State             string
	// Route is how the film's chunks came to the page (D761 §6), empty where it did not say.
	Route string
	// History is the player's recent history, oldest first (D761 §2); the newest MaxPlayerHistory
	// are kept.
	History []Moment
}

// Summary is a kept report as the admin's list names it.
type Summary struct {
	ID int64
	// UserName is who made it, empty once their account is deleted.
	UserName string
	MadeAt   time.Time
	Version  string
	Words    string
	// SoundOffset is the sound offset the report suggests for a file (D537); nil for none, or once
	// the file is deleted.
	SoundOffset *SoundOffset
	// IsSeen is whether an admin has seen it listed (MarkSeen): one not seen is new (D837 §8).
	IsSeen bool
}

// Make gathers a report, the core's recent log and each node's, and keeps it; it says the report's
// id. A node that does not answer within NodeAnswerWithin is kept absent, with why.
func (keeper *Keeper) Make(ctx context.Context, request Request) (int64, error) {
	now := keeper.parts.Clock.Now()
	made, err := keeper.parts.Database.Read().CountProblemReportsByAfter(ctx,
		sqlcgen.CountProblemReportsByAfterParams{UserID: &request.UserID, After: now.Add(-time.Hour).UnixMilli()})
	if err != nil {
		return 0, fmt.Errorf("count the person's problem reports: %w", err)
	}
	if made >= PerPersonPerHour {
		return 0, ErrTooMany
	}
	gathered, err := keeper.gather(ctx, request, now)
	if err != nil {
		return 0, err
	}
	encoded, err := json.Marshal(gathered)
	if err != nil {
		return 0, fmt.Errorf("encode the problem report: %w", err)
	}
	var reportID int64
	err = keeper.parts.Database.Write(ctx, func(queries *sqlcgen.Queries) error {
		var added error
		params := sqlcgen.AddProblemReportParams{
			UserID: &request.UserID, MadeAtMs: now.UnixMilli(), Version: keeper.parts.Version, Words: request.Words,
			GatheredJSON: string(encoded),
		}
		if suggested := request.SoundOffset; suggested != nil {
			params.SoundFileID, params.SoundOffsetMs = &suggested.FileID, &suggested.OffsetMs
		}
		reportID, added = queries.AddProblemReport(ctx, params)
		return added
	})
	if err != nil {
		return 0, fmt.Errorf("keep the problem report: %w", err)
	}
	attributes := []any{"reportId", reportID, "userId", request.UserID, "deviceId", request.DeviceID}
	// A cast's remote that knew no playback of its receiver's sends none: no playbackId=0 to join by
	// (proposals-2026-12-02 E6).
	if request.Playback != nil && request.Playback.PlaybackID != 0 {
		attributes = append(attributes, "playbackId", request.Playback.PlaybackID)
	}
	keeper.parts.Logger.InfoContext(ctx, "made a problem report",
		append([]any{slogx.EventKey, "problemReportMade"}, attributes...)...)
	return reportID, nil
}

// Details is the shareable text of a report gathered now from request and named for userName, as
// Diagnostics' Copy details gives it (D837 §2), with the core's machine and its Go version beside the
// device. It is never kept: it counts against no limit, is listed nowhere and raises no notice, and
// its names are hidden by the scrubber every shareable report's are (D524).
func (keeper *Keeper) Details(ctx context.Context, request Request, userName string) (string, error) {
	now := keeper.parts.Clock.Now()
	gathered, err := keeper.gather(ctx, request, now)
	if err != nil {
		return "", err
	}
	report := gathered.report(now.UTC(), keeper.parts.Version, request.Words)
	report.Reporter.UserName, report.Machine = userName, MachineFacts(host.Describe())
	rendered, err := keeper.render(ctx, report, request.UserID, Options{Form: FormShareable})
	if err != nil {
		return "", err
	}
	return rendered.Whole, nil
}

// MachineFacts are the facts of the machine the program runs on, whose operating system is system:
// its platform, Go version and CPUs, and its operating system in full, as This machine's "In full"
// shows it (the inventory's row of them: all of it in Copy details). A fact system does not say is
// left out.
func MachineFacts(system host.System) []Fact {
	facts := []Fact{{Name: "System", Value: runtime.GOOS + "/" + runtime.GOARCH + ", " + runtime.Version() + ", " +
		strconv.Itoa(runtime.NumCPU()) + " CPUs"}}
	for _, fact := range []Fact{
		{Name: "Distributor", Value: system.Distribution},
		{Name: "Description", Value: system.Description},
		{Name: "Release", Value: system.Release},
		{Name: "Codename", Value: system.Codename},
		{Name: "Kernel", Value: system.Kernel},
	} {
		if fact.Value != "" {
			facts = append(facts, fact)
		}
	}
	return facts
}

// gather is what a report made now from request holds, before it is kept or rendered.
func (keeper *Keeper) gather(ctx context.Context, request Request, now time.Time) (gatheredReport, error) {
	gathered := gatheredReport{
		Salt: NewSalt(), DeviceName: request.DeviceName, DeviceID: request.DeviceID, Page: request.Page,
		Components: keeper.components(ctx, now),
	}
	for _, fact := range request.Device {
		gathered.Device = append(gathered.Device, gatheredFact(fact))
	}
	if request.Playback != nil {
		gathered.Playback = keeper.playback(ctx, *request.Playback)
	}
	if len(request.ClientFailures) > 0 {
		gathered.ClientFailures = gatherClientFailures(request.ClientFailures)
	}
	if keeper.parts.FailedFiles != nil {
		failed, failedErr := keeper.parts.FailedFiles(ctx)
		if failedErr != nil {
			return gatheredReport{}, fmt.Errorf("gather the files that failed: %w", failedErr)
		}
		gathered.FailedFiles, gathered.FailedFilesLeftOut = gatherFailedFiles(failed)
	}
	gathered.Strangers = gatherStrangers(keeper.parts.Strangers)
	gathered.Zone = gatherZone(ctx, keeper.parts.Zone, now)
	if !request.DeviceNow.IsZero() {
		gathered.DeviceNowMs = request.DeviceNow.UnixMilli()
	}
	return gathered, nil
}

// components are the core's recent log as of now, each live node's and the household's own relay's
// and discovery's, those asked at once.
func (keeper *Keeper) components(ctx context.Context, now time.Time) []gatheredComponent {
	var cores []gatheredComponent
	core := gatheredComponent{Name: "core", Version: keeper.parts.Version}
	if keeper.parts.Recent == nil {
		core.Absent = "this core keeps no recent log"
	} else {
		if earlier, has := keeper.earlierComponent(ctx); has {
			cores = append(cores, earlier)
		}
		var log nodeproto.RecentLog
		log.Add(keeper.parts.Recent.Lines(now)...)
		core.Lines = log.Lines
	}
	cores = append(cores, core)
	var asks []func(context.Context) []gatheredComponent
	liveNodes, err := keeper.parts.Database.Read().ListLiveNodes(ctx)
	if err != nil {
		cores = append(cores, gatheredComponent{
			Name: "every node", Node: true,
			Absent: "the nodes could not be listed: " + err.Error(),
		})
	}
	for _, node := range liveNodes {
		asks = append(asks, func(ctx context.Context) []gatheredComponent {
			return keeper.nodeComponents(ctx, now, node.ID, node.Name)
		})
	}
	asks = append(asks, keeper.ownAsks()...)
	answers := make([][]gatheredComponent, len(asks))
	var asked guard.Group
	for index, ask := range asks {
		// An ask that panics gives no part: the report is made of the others.
		asked.Go(ctx, keeper.parts.Logger, "problemReportAsk", func() { answers[index] = ask(ctx) })
	}
	asked.Wait()
	components := cores
	for _, answer := range answers {
		components = append(components, answer...)
	}
	return components
}

// errNoAnswerInTime ends an ask that took longer than NodeAnswerWithin.
var errNoAnswerInTime = errors.New("no answer in time")

// answerWithin is ctx ended, by errNoAnswerInTime, after NodeAnswerWithin on the keeper's clock, and
// what ends it at once; a node and a household's own service are each asked within it.
func (keeper *Keeper) answerWithin(ctx context.Context) (context.Context, func()) {
	asking, cancel := context.WithCancelCause(ctx)
	limit := keeper.parts.Clock.NewTimer(NodeAnswerWithin)
	guard.Go(ctx, keeper.parts.Logger, "problemReportAnswerWithin", func() {
		select {
		case <-limit.C():
			cancel(errNoAnswerInTime)
		case <-asking.Done():
		}
	})
	return asking, func() {
		limit.Stop()
		cancel(nil)
	}
}

// earlierComponent is the core's lines from before it last started, the newest EarlierLinesMost of
// them in its recent log files, or why they cannot be read; none when the files hold none.
func (keeper *Keeper) earlierComponent(ctx context.Context) (gatheredComponent, bool) {
	earlier := gatheredComponent{Name: earlierCoreName}
	lines, unread, err := keeper.parts.Recent.Earlier(EarlierLinesMost)
	if unread > 0 || err != nil {
		keeper.parts.Logger.WarnContext(ctx, "the recent log's files did not all read for a problem report",
			slogx.EventKey, "problemReportEarlierUnread", "unreadLines", unread, "err", err)
	}
	if len(lines) == 0 {
		if err != nil {
			earlier.Absent = "the core's recent log files cannot be read: " + err.Error()
			return earlier, true
		}
		return earlier, false
	}
	var log nodeproto.RecentLog
	log.Add(lines...)
	earlier.Lines = log.Lines
	return earlier, true
}

// nodeComponents are one node's recent log, or why it gave none, after its lines from before it
// last started where it sent some or said why it could not (proposals-2026-12-02 E4).
func (keeper *Keeper) nodeComponents(
	ctx context.Context, now time.Time, nodeID int64, name string,
) []gatheredComponent {
	component := gatheredComponent{Name: name, Node: true}
	connection, heard := keeper.parts.Connections.NodeConnection(ctx, nodeID)
	if connection != nodes.Connected {
		component.Absent = absentReason(fmt.Sprintf("not connected (%s)", connection), now, heard)
		return []gatheredComponent{component}
	}
	asking, done := keeper.answerWithin(ctx)
	defer done()
	log, err := keeper.parts.NodeLogs.RecentLog(asking, nodeID)
	if err != nil {
		component.Absent = absentReason(fmt.Sprintf("no recent log within %s: %v", NodeAnswerWithin, err), now, heard)
		return []gatheredComponent{component}
	}
	if log.EarlierUnread > 0 || log.EarlierFailure != "" {
		keeper.parts.Logger.WarnContext(ctx, "a node's recent log files did not all read for a problem report",
			slogx.EventKey, "problemReportEarlierUnread", "nodeId", nodeID, "unreadLines", log.EarlierUnread,
			"err", log.EarlierFailure)
	}
	return answered(component, log, "the node's")
}

// answered are a component's recent log as it answered, after its lines from before it last started
// where it sent some, or said why whose recent log files could not be read.
func answered(component gatheredComponent, log nodeproto.RecentLog, whose string) []gatheredComponent {
	component.Lines = log.Lines
	earlier := gatheredComponent{Name: component.Name, Node: component.Node, Earlier: true, Lines: log.Earlier}
	switch {
	case len(log.Earlier) > 0:
	case log.EarlierFailure != "":
		earlier.Absent = whose + " recent log files cannot be read: " + log.EarlierFailure
	default:
		return []gatheredComponent{component}
	}
	return []gatheredComponent{earlier, component}
}

// absentReason is why a node gave no log, with when it was last heard.
func absentReason(why string, now, heard time.Time) string {
	if heard.IsZero() {
		return why + ", not heard since the core started"
	}
	return fmt.Sprintf("%s, last heard %s ago", why, now.Sub(heard).Round(time.Second))
}

// playback is the player's state with its file's shape, where the file is known and probed.
func (keeper *Keeper) playback(ctx context.Context, request PlaybackRequest) *gatheredPlayback {
	kept := &gatheredPlayback{
		PlaybackID: request.PlaybackID, ItemID: request.ItemID, FileID: request.FileID,
		PositionMs: request.Position.Milliseconds(), Quality: request.Quality, State: request.State,
		Route: request.Route,
	}
	if len(request.History) > 0 {
		kept.History = gatherHistory(request.History)
	}
	if request.FileID <= 0 {
		return kept
	}
	file, err := keeper.parts.Database.Read().GetPlayableFile(ctx, request.FileID)
	if err != nil {
		return kept
	}
	probe, err := library.ProbeOf(file.ProbeJSON)
	if err != nil {
		return kept
	}
	kept.File = &gatheredFile{Path: string(file.ReportedPathRaw), Probe: probe}
	if file.SizeBytes != nil {
		kept.File.SizeBytes = *file.SizeBytes
	}
	return kept
}

// Before is where a page of the list starts: just after the report made at MadeAtMs with ID, in the
// list's order. The zero Before starts the first page.
type Before struct {
	MadeAtMs int64
	ID       int64
}

// List is a page of the kept reports, the newest first, from before, at most limit of them; one
// past KeptFor is not listed, though Expire has yet to delete it (D891 §3).
func (keeper *Keeper) List(ctx context.Context, before Before, limit int64) ([]Summary, error) {
	if before == (Before{}) {
		before = Before{MadeAtMs: math.MaxInt64, ID: math.MaxInt64}
	}
	rows, err := keeper.parts.Database.Read().ListProblemReports(ctx, sqlcgen.ListProblemReportsParams{
		Since: keeper.keptSince(), BeforeMadeAtMs: before.MadeAtMs, BeforeID: before.ID, RowLimit: limit,
	})
	if err != nil {
		return nil, fmt.Errorf("list the problem reports: %w", err)
	}
	summaries := make([]Summary, 0, len(rows))
	for _, row := range rows {
		summary := Summary{
			ID: row.ID, MadeAt: time.UnixMilli(row.MadeAtMs).UTC(), Version: row.Version,
			Words: row.Words, IsSeen: row.SeenAtMs != nil,
		}
		if row.UserName != nil {
			summary.UserName = *row.UserName
		}
		if row.SoundFileID != nil && row.SoundOffsetMs != nil {
			summary.SoundOffset = &SoundOffset{FileID: *row.SoundFileID, OffsetMs: *row.SoundOffsetMs}
		}
		summaries = append(summaries, summary)
	}
	return summaries, nil
}

// Unseen is how many kept reports no admin has seen listed: the new-report notice (D837 §8).
func (keeper *Keeper) Unseen(ctx context.Context) (int64, error) {
	unseen, err := keeper.parts.Database.Read().CountProblemReportsUnseen(ctx, keeper.keptSince())
	if err != nil {
		return 0, fmt.Errorf("count the problem reports not seen: %w", err)
	}
	return unseen, nil
}

// MarkSeen keeps that an admin has seen the reports listed, up to the newest id they were shown: one
// for every admin, so the new-report notice ends for all (D837 §8). A report made after the list was
// read has a greater id and stays new; one seen before keeps when it was.
func (keeper *Keeper) MarkSeen(ctx context.Context, newestID int64) error {
	at := keeper.parts.Clock.Now().UnixMilli()
	err := keeper.parts.Database.Write(ctx, func(queries *sqlcgen.Queries) error {
		_, marking := queries.SetProblemReportsSeen(ctx, sqlcgen.SetProblemReportsSeenParams{
			AtMs: &at, NewestID: newestID,
		})
		return marking
	})
	if err != nil {
		return fmt.Errorf("keep the problem reports up to %d seen: %w", newestID, err)
	}
	return nil
}

// Download renders one kept report in the form options name, the names the database holds now looked
// for in its free text; one past KeptFor is not there.
func (keeper *Keeper) Download(ctx context.Context, reportID int64, options Options) (Rendered, error) {
	row, err := store.OrNotFound(keeper.parts.Database.Read().GetProblemReport(ctx,
		sqlcgen.GetProblemReportParams{ID: reportID, Since: keeper.keptSince()}))
	if errors.Is(err, store.ErrNotFound) {
		return Rendered{}, ErrNoReport
	}
	if err != nil {
		return Rendered{}, fmt.Errorf("read problem report %d: %w", reportID, err)
	}
	var gathered gatheredReport
	if err = strictjson.Unmarshal([]byte(row.GatheredJSON), &gathered); err != nil {
		return Rendered{}, fmt.Errorf("read problem report %d's gathering: %w", reportID, err)
	}
	report := gathered.report(time.UnixMilli(row.MadeAtMs).UTC(), row.Version, row.Words)
	if row.UserName != nil {
		report.Reporter.UserName = *row.UserName
	}
	var reporter int64
	if row.UserID != nil {
		reporter = *row.UserID
	}
	return keeper.render(ctx, report, reporter, options)
}

// Sent is one kept report's sent form (D920 §3), what an admin is shown and sends: at most SentLimit
// bytes, every other library's names left as their tags.
func (keeper *Keeper) Sent(ctx context.Context, reportID int64) (string, error) {
	rendered, err := keeper.Download(ctx, reportID, Options{Form: FormSent})
	return rendered.Whole, err
}

// SentText is markdown, a text the keeper did not make, as it is sent (D920 §3): every household
// person's name the database holds, every e-mail address and every public IP address replaced by its
// tag, and all else as it is, a file's own tags too.
func (keeper *Keeper) SentText(ctx context.Context, markdown string) (string, error) {
	var report Report
	if err := AddKnown(ctx, keeper.parts.Database, "", &report); err != nil {
		return "", err
	}
	return SentText(keeper.textSalt, markdown, report.Known), nil
}

// SentText is markdown as it is sent (D920 §3), tagged with salt: of known, only the people's names
// and e-mail addresses are looked for; every e-mail address and public IP address is tagged too; a
// URL's sign-in, query and fragment are dropped, as from every form.
func SentText(salt []byte, markdown string, known []Known) string {
	scrubber := newScrubber(newNames(salt, nil))
	for _, each := range known {
		if each.Kind == KindUser || each.Kind == KindEmail {
			scrubber.know(each.Kind, each.Value, false)
		}
	}
	return scrubber.scrubKeepingFileTags(markdown).read(Options{Form: FormSent})
}

// render is report in the form options name, the names the database holds now looked for in its free
// text and the lines of people other than reporter left out.
func (keeper *Keeper) render(ctx context.Context, report Report, reporter int64, options Options) (Rendered, error) {
	if knownErr := AddKnown(ctx, keeper.parts.Database, keeper.house(), &report); knownErr != nil {
		return Rendered{}, knownErr
	}
	if foldersErr := AddFolders(ctx, keeper.parts.Database, &report); foldersErr != nil {
		return Rendered{}, foldersErr
	}
	if othersErr := LeaveOutOthersLines(ctx, keeper.parts.Database, &report, reporter); othersErr != nil {
		return Rendered{}, othersErr
	}
	if devicesErr := AddDevices(ctx, keeper.parts.Database, &report); devicesErr != nil {
		return Rendered{}, devicesErr
	}
	return Render(report, options)
}

// house is the household's realm name now, empty for none.
func (keeper *Keeper) house() string {
	if keeper.parts.House == nil {
		return ""
	}
	return keeper.parts.House()
}

// NewSalt is a new report's own salt, random: every report has one (Report.Salt).
func NewSalt() []byte {
	salt := make([]byte, saltBytes)
	_, _ = rand.Read(salt) // crypto/rand.Read never fails (Go 1.24)
	return salt
}

// AddKnown sets report's Known to every name database holds that can say whose the report is, and
// house, the household's name, when not empty, and adds the other libraries' roots to its
// OtherRoots. A download from Copy details on Diagnostics and a report made on the command line (D524 §5) both
// look the names up by it.
func AddKnown(ctx context.Context, database *store.Database, house string, report *Report) error {
	names, err := database.Read().ListProblemReportKnownNames(ctx)
	if err != nil {
		return fmt.Errorf("list the names a problem report hides: %w", err)
	}
	report.Known = make([]Known, 0, len(names)+1)
	for _, name := range names {
		if name.Value == "" {
			continue
		}
		known := Known{Kind: Kind(name.Kind), Value: name.Value, Other: name.IsOther != 0}
		report.Known = append(report.Known, known)
		if known.Kind == KindPath && known.Other {
			report.OtherRoots = append(report.OtherRoots, known.Value)
		}
	}
	if house != "" {
		report.Known = append(report.Known, Known{Kind: KindHouse, Value: house})
	}
	return nil
}

// Delete deletes one kept report; false when there was none.
func (keeper *Keeper) Delete(ctx context.Context, reportID int64) (bool, error) {
	var deleted int64
	err := keeper.parts.Database.Write(ctx, func(queries *sqlcgen.Queries) error {
		var deleting error
		deleted, deleting = queries.DeleteProblemReport(ctx, reportID)
		return deleting
	})
	if err != nil {
		return false, fmt.Errorf("delete problem report %d: %w", reportID, err)
	}
	return deleted > 0, nil
}

// keptSince is when the oldest report still kept was made, in Unix milliseconds.
func (keeper *Keeper) keptSince() int64 {
	return keeper.parts.Clock.Now().Add(-KeptFor).UnixMilli()
}

// EventExpired is the log's event of the reports Expire deleted.
const EventExpired = "problemReportsExpired"

// Expire deletes the reports made more than KeptFor ago (D524 §4).
func (keeper *Keeper) Expire(ctx context.Context) error {
	before := keeper.keptSince()
	var deleted int64
	err := keeper.parts.Database.Write(ctx, func(queries *sqlcgen.Queries) error {
		var deleting error
		deleted, deleting = queries.DeleteProblemReportsMadeBefore(ctx, before)
		return deleting
	})
	if err != nil {
		return fmt.Errorf("delete the problem reports past their %s: %w", KeptFor, err)
	}
	if deleted > 0 {
		keeper.parts.Logger.InfoContext(ctx, "deleted problem reports past their keeping",
			slogx.EventKey, EventExpired, "count", deleted)
	}
	return nil
}

// Expiring deletes the reports past their keeping at each tick, until ctx ends, so a report no one
// lists still goes when its time is up.
func (keeper *Keeper) Expiring(ctx context.Context, tick <-chan time.Time) {
	for {
		if err := keeper.Expire(ctx); err != nil && ctx.Err() == nil {
			keeper.parts.Logger.WarnContext(ctx, "could not delete problem reports past their keeping",
				slogx.EventKey, "problemReportsDeleteFailed", "err", err)
		}
		select {
		case <-ctx.Done():
			return
		case <-tick:
		}
	}
}
