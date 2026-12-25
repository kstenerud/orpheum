// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"cmp"
	"context"
	"fmt"
	"slices"
	"time"

	"github.com/kstenerud/orpheum/internal/core/backup"
	"github.com/kstenerud/orpheum/internal/core/discovery"
	"github.com/kstenerud/orpheum/internal/core/jobs"
	"github.com/kstenerud/orpheum/internal/core/library"
	"github.com/kstenerud/orpheum/internal/core/nodes"
	"github.com/kstenerud/orpheum/internal/core/providers"
	"github.com/kstenerud/orpheum/internal/core/providers/trakt"
	"github.com/kstenerud/orpheum/internal/core/settings"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// AttentionPagesBody is what needs an admin by the page it belongs to and is fixed on, the table of
// D538 §12 (pages-spec "What counts as needing attention"): the menu marks each page that has any,
// Overview lists every item under its page, and each page's Needs you shows its
// own. A page with nothing is absent; a later server may add pages, which a client skips.
type AttentionPagesBody struct {
	// LibrarySetup: library folders and disks offline, scans waiting before removing files, what
	// scans could not read, rescans that gave up.
	LibrarySetup *AttentionPageBody `json:"librarySetup,omitempty"`
	// TitlesToCheck: films and series waiting for a match, series read wrongly, films without sound.
	TitlesToCheck *AttentionPageBody `json:"titlesToCheck,omitempty"`
	// Diagnostics: a doctor's problem or check, work failing, a destination not answering, failures
	// of unknown cause, a machine locked, outdated or silent, a new problem report (D837).
	Diagnostics *AttentionPageBody `json:"diagnostics,omitempty"`
	// Settings: an outside service refusing its key or missing it, a secret to enter again, Trakt
	// refusing this server's app, not answering or its clock far from this server's (D836).
	Settings *AttentionPageBody `json:"settings,omitempty"`
	// Update: a newer version, a security fix this one lacks, the check failing, a pinned tag, a
	// newer compose file; the newest backup old, a backup's copy not written (D835 §4).
	Update *AttentionPageBody `json:"update,omitempty"`
	// Network: this server stood aside as a copy or a copy of it refused, the addresses expired,
	// another server enrolled in its place, dead ends in the last week, the protocol ending, the
	// house's HTTPS port open to the internet, the public name's certificate not obtained (D834 §5).
	Network *AttentionPageBody `json:"network,omitempty"`
	// counted is how many of every page's items the navigation counts: each page's counted, summed.
	counted int
}

// AttentionPageBody is one page's items: its problems first, then its notices.
type AttentionPageBody struct {
	IsProblem bool                `doc:"Whether any of its items is a problem, not only a notice" json:"isProblem"`
	Items     []AttentionItemBody `json:"items"                                                    maxItems:"100"`
	ItemCount int                 `doc:"How many items it has in all; items lists the first 100" json:"itemCount"`
}

// AttentionItemBody is one thing that needs an admin, with what its line says and links to: the
// fields its kind names, the rest absent.
type AttentionItemBody struct {
	// Kind is what it is; a later server may add kinds, which a client skips (D432 §2).
	Kind      string `enum:"folderOffline,diskOffline,folderWaiting,unread,rescanGaveUp,needsMatch,seriesReadWrongly,filmsWithoutSound,finding,workFailing,destinationDown,diskFull,certificateMissing,unknownFailures,failedFiles,machineLocked,machineOutdated,machineSilent,keyRefused,keyMissing,secretNeedsReentry,updateAvailable,updateWaitsOnDiscovery,securityFix,releaseWithdrawn,updateCheckFailed,composePinned,composeNewer,stoodAside,copyRefused,rekeyEquivocated,addressesExpired,removed,deadEnds,protocolEnding,homePortExposed,scansLimited,scansUnmatched,traktNotAnswering,traktAppRefused,traktClockApart,backupOld,backupCopyFailed,workStuck,tooSlowToConvert,wrongLinks,problemReportNew" json:"kind"` //nolint:lll // one struct tag
	IsProblem bool   `doc:"A problem, shown first and in the problem style; otherwise a notice" json:"isProblem"`
	// Count is how many: files waiting removal (folderWaiting), files and folders unread (unread),
	// titles (needsMatch, seriesReadWrongly, filmsWithoutSound), jobs failed (workFailing), kinds
	// of work alerting (unknownFailures), dead ends (deadEnds), seconds this server's clock is from
	// Trakt's (traktClockApart), runs stuck on a machine (workStuck), wrong secrets for the server's
	// links in the last hour (wrongLinks), problem reports no admin has seen (problemReportNew).
	Count int64 `json:"count,omitempty"`
	// ProblemBeganAtMs is when its problem began: offline, waiting, given up, down, last heard, stood aside,
	// refused, expired, removed, last refused for its limit (scansLimited), the newest backup made
	// (backupOld), the first run stuck given up on (workStuck).
	ProblemBeganAtMs int64 `json:"problemBeganAtMs,omitempty"`
	// LibraryID and LibraryName name its library; NodeName its machine; RootPath its library
	// folder; MountPath the disk inside it (diskOffline). A folder's anchor is its machine and path.
	LibraryID   int64  `json:"libraryId,omitempty"`
	LibraryName string `json:"libraryName,omitempty"`
	NodeName    string `json:"nodeName,omitempty"`
	RootPath    string `json:"rootPath,omitempty"`
	MountPath   string `json:"mountPath,omitempty"`
	// Finding is a doctor's finding not ok (finding): a fail is a problem, a warn a check.
	Finding *FindingBody `json:"finding,omitempty"`
	// Destination is the destination down (destinationDown), as Activity lists it.
	Destination *DestinationBody `json:"destination,omitempty"`
	// Prepared is the prepared directory of the machine whose disk is too full to prepare videos
	// (diskFull), as its last status said it; absent when it has not said.
	Prepared *PreparedBody `json:"prepared,omitempty"`
	// Name is the outside service (keyRefused, keyMissing), the secret (secretNeedsReentry), the
	// public name (certificateMissing), where a copy tried to start (copyRefused), or the address of
	// an outside tool asking for scans (scansLimited, scansUnmatched).
	Name string `json:"name,omitempty"`
	// Version is the newest release (updateAvailable), the first with the fix (securityFix), the
	// server's own when withdrawn (releaseWithdrawn), or the tag pinned (composePinned).
	Version string `json:"version,omitempty"`
	// Detail is what went wrong, for the admin: the fix lacking (securityFix), why the release was
	// withdrawn (releaseWithdrawn), the reading's problem (updateCheckFailed), why a scan waits
	// (folderWaiting).
	Detail string `json:"detail,omitempty"`
	// WindowHours is how far back Count looks (workFailing): jobHealthWindowHours.
	WindowHours int64 `json:"windowHours,omitempty"`
	// Until is the date the discovery stops answering this protocol (protocolEnding).
	Until string `json:"until,omitempty"`
}

// The kinds of attention items, as AttentionItemBody's enum says them.
const (
	attentionFolderOffline      = "folderOffline"
	attentionDiskOffline        = "diskOffline"
	attentionFolderWaiting      = "folderWaiting"
	attentionUnread             = "unread"
	attentionRescanGaveUp       = "rescanGaveUp"
	attentionNeedsMatch         = "needsMatch"
	attentionSeriesReadWrongly  = "seriesReadWrongly"
	attentionFilmsWithoutSound  = "filmsWithoutSound"
	attentionFinding            = "finding"
	attentionWorkFailing        = "workFailing"
	attentionDestinationDown    = "destinationDown"
	attentionDiskFull           = "diskFull"
	attentionCertificateMissing = "certificateMissing"
	attentionUnknownFailures    = "unknownFailures"
	attentionFailedFiles        = "failedFiles"
	attentionMachineLocked      = "machineLocked"
	attentionMachineOutdated    = "machineOutdated"
	attentionMachineSilent      = "machineSilent"
	attentionKeyRefused         = "keyRefused"
	attentionKeyMissing         = "keyMissing"
	attentionSecretNeedsReentry = "secretNeedsReentry"
	attentionUpdateAvailable    = "updateAvailable"
	attentionUpdateWaits        = "updateWaitsOnDiscovery"
	attentionSecurityFix        = "securityFix"
	attentionReleaseWithdrawn   = "releaseWithdrawn"
	attentionUpdateCheckFailed  = "updateCheckFailed"
	attentionComposePinned      = "composePinned"
	attentionComposeNewer       = "composeNewer"
	attentionStoodAside         = "stoodAside"
	attentionCopyRefused        = "copyRefused"
	attentionRekeyEquivocated   = "rekeyEquivocated"
	attentionAddressesExpired   = "addressesExpired"
	attentionRemoved            = "removed"
	attentionDeadEnds           = "deadEnds"
	attentionProtocolEnding     = "protocolEnding"
	attentionHomePortExposed    = "homePortExposed"
	attentionScansLimited       = "scansLimited"
	attentionScansUnmatched     = "scansUnmatched"
	attentionTraktNotAnswering  = "traktNotAnswering"
	attentionTraktAppRefused    = "traktAppRefused"
	attentionTraktClockApart    = "traktClockApart"
	attentionBackupOld          = "backupOld"
	attentionBackupCopyFailed   = "backupCopyFailed"
	attentionWorkStuck          = "workStuck"
	attentionTooSlowToConvert   = "tooSlowToConvert"
	attentionWrongLinks         = "wrongLinks"
	attentionProblemReportNew   = "problemReportNew"
)

// attentionPage is one page's items as they are gathered.
type attentionPage []AttentionItemBody

// body is the page as the API says it, its problems first, or nil when it has no item.
func (page attentionPage) body() *AttentionPageBody {
	if len(page) == 0 {
		return nil
	}
	items := slices.Clone(page)
	slices.SortStableFunc(items, func(a, b AttentionItemBody) int {
		return cmp.Compare(boolRank(b.IsProblem), boolRank(a.IsProblem))
	})
	return &AttentionPageBody{
		IsProblem: items[0].IsProblem, Items: items[:min(len(items), attentionListedAtMost)], ItemCount: len(items),
	}
}

// boolRank is 1 for true, so a sort puts the trues first by comparing b with a.
func boolRank(is bool) int {
	if is {
		return 1
	}
	return 0
}

// attentionPages is what needs an admin by page (D538 §12), from the counts body already holds and
// the reads the Diagnostics, Update and Network pages make. It reads more than the tray's counts, so a
// part that cannot be read leaves the pages out, logged, and the counts still answer as before.
func (server *Server) attentionPages(
	ctx context.Context, dependencies *Dependencies, body *NeedsAttentionBody, places attentionPlaces,
) *AttentionPagesBody {
	librarySetup := append(libraryAttention(body, places), server.scanAsks.attention(dependencies.Clock.Now())...)
	titles := titlesAttention(body)
	diagnostics, err := server.diagnosticsAttention(ctx, dependencies, body)
	var keys, update attentionPage
	if err == nil {
		keys, err = settingsAttention(ctx, dependencies)
	}
	if err == nil {
		var backups attentionPage
		backups, err = backupAttention(ctx, dependencies)
		update = append(updateAttention(dependencies), backups...)
	}
	if err != nil {
		server.logger.WarnContext(ctx, "what needs an admin by page was left out; the counts still answer",
			slogx.EventKey, "needsAttentionByPageOmitted",
			"err", err)
		return nil
	}
	var network attentionPage
	if dependencies.Discovery != nil {
		network = append(networkAttention(dependencies.Discovery.Status()), server.homePortAttention()...)
	}
	network = append(network, certificateAttention(dependencies.System)...)
	network = append(network, wrongLinksAttention(dependencies)...)
	pages := &AttentionPagesBody{
		LibrarySetup: librarySetup.body(), TitlesToCheck: titles.body(), Diagnostics: diagnostics.body(),
		Settings: keys.body(), Update: update.body(), Network: network.body(),
	}
	for _, page := range []attentionPage{librarySetup, titles, diagnostics, keys, update, network} {
		pages.counted += page.counted()
	}
	return pages
}

// counted is how many of the page's items the navigation counts (D831, the plan's question 6.2): its
// problems, and the notices that end when an admin looks. A standing notice, a newer version or a
// pinned tag, is shown and not counted, or "Nothing needs you" would never show.
func (page attentionPage) counted() int {
	count := 0
	for _, item := range page {
		if item.IsProblem || isEndedByLooking(item.Kind) {
			count++
		}
	}
	return count
}

// isEndedByLooking is whether a notice of kind ends when an admin looks at its list, and so is
// counted as a problem is: the files failed unseen, and the problem reports no admin has seen.
func isEndedByLooking(kind string) bool {
	return kind == attentionFailedFiles || kind == attentionProblemReportNew
}

// attentionPlaces are the library places the tray's counts were read from, listed again by page.
type attentionPlaces struct {
	offline []library.Offline
	waiting []library.WaitingRemovals
	unread  []library.UnreadPath
}

// libraryAttention is Library setup's items: each folder and disk offline, each folder whose scan
// waits, what could not be read by library, each rescan given up, and the files that failed.
func libraryAttention(body *NeedsAttentionBody, places attentionPlaces) attentionPage {
	var page attentionPage
	for _, missing := range places.offline {
		kind := attentionFolderOffline
		if missing.MountPath != "" {
			kind = attentionDiskOffline
		}
		page = append(page, AttentionItemBody{
			Kind: kind, IsProblem: true, ProblemBeganAtMs: missing.Since.UnixMilli(), LibraryID: missing.LibraryID,
			LibraryName: missing.LibraryName, NodeName: missing.NodeName, RootPath: missing.RootPath,
			MountPath: missing.MountPath,
		})
	}
	for _, root := range places.waiting {
		page = append(page, AttentionItemBody{
			Kind: attentionFolderWaiting, IsProblem: true, Count: int64(root.FileCount),
			ProblemBeganAtMs: root.Since.UnixMilli(), LibraryID: root.LibraryID, LibraryName: root.LibraryName,
			NodeName: root.NodeName, RootPath: root.RootPath, Detail: root.Reason,
		})
	}
	page = append(page, unreadByLibrary(places.unread)...)
	for _, given := range body.RescansGivenUp {
		page = append(page, AttentionItemBody{
			Kind: attentionRescanGaveUp, IsProblem: true, ProblemBeganAtMs: given.GivenUpAtMs,
			LibraryID: given.LibraryID, LibraryName: given.Name,
		})
	}
	return append(page, failedFilesItems(body)...)
}

// unreadByLibrary is one item a library and machine for what scans could not read, counted: the
// Files page lists them one by one.
func unreadByLibrary(unread []library.UnreadPath) attentionPage {
	type place struct {
		libraryID int64
		nodeName  string
	}
	var page attentionPage
	found := map[place]int{}
	for _, path := range unread {
		at := place{path.LibraryID, path.NodeName}
		index, isFound := found[at]
		if !isFound {
			index = len(page)
			found[at] = index
			page = append(page, AttentionItemBody{
				Kind: attentionUnread, IsProblem: true, ProblemBeganAtMs: path.Since.UnixMilli(),
				LibraryID: path.LibraryID, LibraryName: path.LibraryName, NodeName: path.NodeName,
			})
		}
		page[index].Count++
		page[index].ProblemBeganAtMs = min(page[index].ProblemBeganAtMs, path.Since.UnixMilli())
	}
	return page
}

// titlesAttention is Titles to check's items, counted as the tray counts them: notices, each title
// still playing as it is.
func titlesAttention(body *NeedsAttentionBody) attentionPage {
	var page attentionPage
	for _, counted := range []struct {
		kind  string
		count int
	}{
		{attentionNeedsMatch, body.MatchCount},
		{attentionSeriesReadWrongly, body.SeriesReadWronglyCount},
		{attentionFilmsWithoutSound, body.FilmsWithoutSoundCount},
	} {
		if counted.count > 0 {
			page = append(page, AttentionItemBody{Kind: counted.kind, Count: int64(counted.count)})
		}
	}
	return page
}

// diagnosticsAttention is Diagnostics' items: the doctor's findings not ok, the jobs failed within the job
// health window, each destination down, each machine whose disk is too full to prepare videos, the
// failures of unknown cause alerting, the problem reports not seen, each machine locked, outdated or
// silent, each connected one's work stuck and each too slow to convert (D837 §8).
func (server *Server) diagnosticsAttention(
	ctx context.Context, dependencies *Dependencies, body *NeedsAttentionBody,
) (attentionPage, error) {
	var page attentionPage
	findings, err := server.collectFindings(ctx, dependencies)
	if err != nil {
		return nil, fmt.Errorf("collect the doctor's findings: %w", err)
	}
	for _, finding := range findings {
		if finding.Verdict != VerdictOK {
			page = append(page, AttentionItemBody{
				Kind: attentionFinding, IsProblem: finding.Verdict == VerdictFailure,
				Finding: &finding,
			})
		}
	}
	window, err := dependencies.Settings.Duration(ctx, settings.JobHealthWindowHours)
	if err != nil {
		return nil, fmt.Errorf("read %s: %w", settings.JobHealthWindowHours, err)
	}
	health, err := dependencies.Jobs.Health(ctx)
	if err != nil {
		return nil, fmt.Errorf("read the queue's health: %w", err)
	}
	var failed int64
	for _, kind := range health {
		failed += kind.FailedCount
	}
	if failed > 0 {
		page = append(page, AttentionItemBody{
			Kind: attentionWorkFailing, IsProblem: true, Count: failed, WindowHours: int64(window / time.Hour),
		})
	}
	nodeName := server.nodeNamer(ctx, dependencies)
	for _, state := range dependencies.Jobs.ParkedDestinations() {
		if parts := jobs.PartsOf(state.Destination); parts.IsPreparedDirectory {
			page = append(page, diskFullItem(dependencies, nodeName(parts.NodeID), state))
			continue
		}
		down := destinationBody(state, nodeName)
		page = append(page, AttentionItemBody{
			Kind: attentionDestinationDown, IsProblem: true, ProblemBeganAtMs: down.DownAtMs,
			Destination: &down,
		})
	}
	page = append(page, failureItems(body)...)
	reports, err := problemReportsAttention(ctx, dependencies)
	if err != nil {
		return nil, err
	}
	page = append(page, reports...)
	machines, err := machinesAttention(ctx, dependencies)
	if err != nil {
		return nil, err
	}
	return append(page, machines...), nil
}

// traktAttention is Trakt's one item for the whole server, whoever linked: Trakt refusing this
// server's app, which only a release with a new one ends, or Trakt not answering for a quarter of an
// hour or more; both problems.
func traktAttention(dependencies *Dependencies) attentionPage {
	if dependencies.Trakt == nil {
		return nil
	}
	var page attentionPage
	problem, since := dependencies.Trakt.Problem()
	switch problem {
	case trakt.ProblemAppRefused:
		page = append(page, AttentionItemBody{
			Kind: attentionTraktAppRefused, IsProblem: true, ProblemBeganAtMs: since.UnixMilli(),
		})
	case trakt.ProblemNotAnswering:
		page = append(page, AttentionItemBody{
			Kind: attentionTraktNotAnswering, IsProblem: true, ProblemBeganAtMs: since.UnixMilli(),
		})
	case trakt.ProblemNone:
	}
	// This server's clock far from Trakt's dates a play sent late wrongly (D622, the clock warning).
	if by, isApart := dependencies.Trakt.ClockApart(); isApart {
		page = append(page, AttentionItemBody{
			Kind: attentionTraktClockApart, IsProblem: true, Count: int64(by.Abs() / time.Second),
		})
	}
	return page
}

// failureItems is the item of the failures of unknown cause alerting, a problem. The files that
// failed are Library setup's (failedFilesItems, D832 §3).
func failureItems(body *NeedsAttentionBody) attentionPage {
	var page attentionPage
	if body.UnknownFailureAlertCount > 0 {
		page = append(page, AttentionItemBody{
			Kind: attentionUnknownFailures, IsProblem: true, Count: int64(body.UnknownFailureAlertCount),
		})
	}
	return page
}

// problemReportsAttention is the item of the problem reports no admin has seen, a notice that ends
// when an admin looks at Problem reports (D837 §8): one for the server, not one for each admin.
func problemReportsAttention(ctx context.Context, dependencies *Dependencies) (attentionPage, error) {
	if dependencies.ProblemReports == nil {
		return nil, nil
	}
	unseen, err := dependencies.ProblemReports.Unseen(ctx)
	if err != nil {
		return nil, fmt.Errorf("count the problem reports not seen: %w", err)
	}
	if unseen == 0 {
		return nil, nil
	}
	return attentionPage{{Kind: attentionProblemReportNew, Count: unseen}}, nil
}

// failedFilesItems is the item of the files that failed since the admin last looked, a notice in
// Library setup, since Files with problems stands beneath Libraries (D832 §3): the list is where they
// are looked at (D583 §3).
func failedFilesItems(body *NeedsAttentionBody) attentionPage {
	if body.FailedFilesUnseenCount == 0 {
		return nil
	}
	return attentionPage{{Kind: attentionFailedFiles, Count: int64(body.FailedFilesUnseenCount)}}
}

// machineAttentionKind is the item a machine's connection makes, and false for one that needs no
// admin: connected, or waiting for the hello it sends on connecting.
func machineAttentionKind(connection nodes.Connection) (string, bool) {
	switch connection {
	case nodes.Locked:
		return attentionMachineLocked, true
	case nodes.NeedsUpdate:
		return attentionMachineOutdated, true
	case nodes.Silent:
		return attentionMachineSilent, true
	case nodes.Connected, nodes.AwaitingHello:
	}
	return "", false
}

// machinesAttention is an item for each media machine locked, outdated or silent, since it was last
// heard from, and each connected one's work stuck and slowness (machineWorkAttention).
func machinesAttention(ctx context.Context, dependencies *Dependencies) (attentionPage, error) {
	listed, err := dependencies.Libraries.NodeRoots(ctx)
	if err != nil {
		return nil, fmt.Errorf("list the nodes: %w", err)
	}
	var page attentionPage
	for _, node := range listed {
		connection, lastHeard := dependencies.NodeReports.NodeConnection(ctx, node.ID)
		kind, isAttention := machineAttentionKind(connection)
		if !isAttention {
			if connection == nodes.Connected {
				work, err := machineWorkAttention(ctx, dependencies, node.ID, node.Name)
				if err != nil {
					return nil, err
				}
				page = append(page, work...)
			}
			continue
		}
		item := AttentionItemBody{Kind: kind, IsProblem: true, NodeName: node.Name}
		if !lastHeard.IsZero() {
			item.ProblemBeganAtMs = lastHeard.UnixMilli()
		}
		page = append(page, item)
	}
	return page, nil
}

// machineWorkAttention is a connected machine's work stuck on a disk that does not answer, a problem
// counted by its runs without their paths (D233 §10, K15), and its being too slow to convert, a
// notice, since films are refused for it (D457).
func machineWorkAttention(
	ctx context.Context, dependencies *Dependencies, nodeID int64, nodeName string,
) (attentionPage, error) {
	var page attentionPage
	if facts, found := dependencies.NodeReports.Facts(nodeName); found && facts.Status != nil &&
		len(facts.Status.Stuck) > 0 {
		item := AttentionItemBody{Kind: attentionWorkStuck, IsProblem: true, NodeName: nodeName}
		for _, stuck := range facts.Status.Stuck {
			item.Count++
			if item.ProblemBeganAtMs == 0 || stuck.GaveUpAtMs < item.ProblemBeganAtMs {
				item.ProblemBeganAtMs = stuck.GaveUpAtMs
			}
		}
		page = append(page, item)
	}
	if dependencies.Chunks == nil {
		return page, nil
	}
	isSlow, err := dependencies.Chunks.IsTooSlowToEncode(ctx, nodeID)
	if err != nil {
		return nil, fmt.Errorf("judge a node's encode speed: %w", err)
	}
	if isSlow {
		page = append(page, AttentionItemBody{Kind: attentionTooSlowToConvert, NodeName: nodeName})
	}
	return page, nil
}

// wrongLinkSecretsPerHourForProblem is how many wrong secrets for the server's links in the last
// hour make a problem on Network: someone may be guessing (D834 §6). It is fixed, not a setting (the
// plan's question 6.1): an address waits auth.LinkWait after a wrong one, so one address tries at
// most about 720 an hour.
const wrongLinkSecretsPerHourForProblem = 30

// wrongLinksAttention is Network's problem while the core has counted
// wrongLinkSecretsPerHourForProblem or more wrong secrets for its links in the last hour, from
// anywhere; nothing otherwise.
func wrongLinksAttention(dependencies *Dependencies) attentionPage {
	if dependencies.Auth == nil {
		return nil
	}
	count := dependencies.Auth.LinkFailures().AtTheCore()
	if count < wrongLinkSecretsPerHourForProblem {
		return nil
	}
	return attentionPage{{Kind: attentionWrongLinks, IsProblem: true, Count: count}}
}

// settingsAttention is Settings' items: each outside service whose key was refused, or missing when
// a request needed it, each secret sealed under a key this server no longer has, then Trakt's,
// which Services shows beside Trakt's switch (D836).
func settingsAttention(ctx context.Context, dependencies *Dependencies) (attentionPage, error) {
	var page attentionPage
	for _, provider := range dependencies.Providers {
		state := provider.State(ctx)
		switch state.Credentials {
		case providers.CredentialsRefused:
			page = append(page, AttentionItemBody{Kind: attentionKeyRefused, IsProblem: true, Name: state.Name})
		case providers.CredentialsMissing:
			page = append(page, AttentionItemBody{Kind: attentionKeyMissing, IsProblem: true, Name: state.Name})
		case providers.CredentialsUnknown, providers.CredentialsAccepted:
		}
	}
	if dependencies.Secrets == nil {
		return append(page, traktAttention(dependencies)...), nil
	}
	statuses, err := dependencies.Secrets.Statuses(ctx)
	if err != nil {
		return nil, fmt.Errorf("list the secrets: %w", err)
	}
	for _, status := range statuses {
		if status.NeedsReentry {
			page = append(page, AttentionItemBody{
				Kind: attentionSecretNeedsReentry, IsProblem: true, Name: saidValue(string(status.Name)),
			})
		}
	}
	return append(page, traktAttention(dependencies)...), nil
}

// updateAttention is Update's items, from what the Update page reads: a newer version, or one held
// back until the discovery is updated (D586 §4), a notice; the security fix this version lacks, this
// version withdrawn (D852 §2) and the last check failing, problems; a pinned tag and a newer compose file, notices.
func updateAttention(dependencies *Dependencies) attentionPage {
	update := knownUpdateOutput(dependencies).Body
	var page attentionPage
	if update.Latest != "" {
		page = append(page, AttentionItemBody{Kind: attentionUpdateAvailable, Version: update.Latest})
	}
	if held := update.HeldBack; held != nil {
		page = append(page, AttentionItemBody{Kind: attentionUpdateWaits, Version: held.Version})
	}
	if fix := update.Security; fix != nil {
		page = append(page, AttentionItemBody{
			Kind: attentionSecurityFix, IsProblem: true, Version: fix.FixedIn, Detail: fix.Summary,
		})
	}
	if update.Withdrawn != nil {
		page = append(page, AttentionItemBody{
			Kind: attentionReleaseWithdrawn, IsProblem: true, Version: update.Version, Detail: update.Withdrawn.Why,
		})
	}
	if update.Problem != "" || update.StaleAtMs != 0 {
		page = append(page, AttentionItemBody{
			Kind: attentionUpdateCheckFailed, IsProblem: true, ProblemBeganAtMs: update.StaleAtMs,
			Detail: update.Problem,
		})
	}
	if update.PinnedTag != "" {
		page = append(page, AttentionItemBody{Kind: attentionComposePinned, Version: update.PinnedTag})
	}
	if update.ComposeFile != nil {
		page = append(page, AttentionItemBody{Kind: attentionComposeNewer})
	}
	return page
}

// backupAttention is the backups' items on Updates and backups, both problems (D835 §3–4): the newest
// backup the server made older than backupAgeWarningHours, judged as orpheum doctor judges it, and the
// last copy into the backup copies folder not written (D595 §8). The copy's failure is said without
// its text, which may hold a path (K15); the page shows it. Nothing without a backups service, and no
// age judged while there is no backup yet, which the page says.
func backupAttention(ctx context.Context, dependencies *Dependencies) (attentionPage, error) {
	var page attentionPage
	if dependencies.Backups == nil {
		return page, nil
	}
	files, err := dependencies.Backups.List()
	if err != nil {
		return nil, fmt.Errorf("list the backups: %w", err)
	}
	if newest, isAny := backup.NewestOf(files); isAny {
		warnAfter, readErr := dependencies.Settings.Duration(ctx, settings.BackupAgeWarningHours)
		if readErr != nil {
			return nil, fmt.Errorf("read %s: %w", settings.BackupAgeWarningHours, readErr)
		}
		if newest.IsOld(dependencies.Clock.Now(), warnAfter) {
			page = append(page, AttentionItemBody{
				Kind: attentionBackupOld, IsProblem: true, ProblemBeganAtMs: newest.MadeAt.UnixMilli(),
			})
		}
	}
	if dependencies.Backups.CopyFailure() != "" {
		page = append(page, AttentionItemBody{Kind: attentionBackupCopyFailed, IsProblem: true})
	}
	return page, nil
}

// networkAttention is Network's items, from the discovery's status as the Network page reads it.
func networkAttention(status discovery.Status) attentionPage {
	standing := discoveryStatusBody(status)
	var page attentionPage
	if standing.StoodAsideAtMs != 0 {
		page = append(page, AttentionItemBody{
			Kind: attentionStoodAside, IsProblem: true, ProblemBeganAtMs: standing.StoodAsideAtMs,
		})
	}
	if standing.CopyRefusedAtMs != 0 {
		page = append(page, AttentionItemBody{
			Kind: attentionCopyRefused, ProblemBeganAtMs: standing.CopyRefusedAtMs, Name: standing.CopyRefusedFrom,
		})
	}
	if standing.RekeyEquivocatedAtMs != 0 {
		page = append(page, AttentionItemBody{
			Kind: attentionRekeyEquivocated, IsProblem: true, ProblemBeganAtMs: standing.RekeyEquivocatedAtMs,
		})
	}
	if !status.DocumentStaleSince.IsZero() {
		page = append(page, AttentionItemBody{
			Kind: attentionAddressesExpired, IsProblem: true, ProblemBeganAtMs: status.DocumentStaleSince.UnixMilli(),
		})
	}
	if !status.RemovedAt.IsZero() {
		page = append(page, AttentionItemBody{
			Kind: attentionRemoved, IsProblem: true, ProblemBeganAtMs: status.RemovedAt.UnixMilli(),
		})
	}
	if status.DeadEndsLastWeek > 0 {
		page = append(page, AttentionItemBody{Kind: attentionDeadEnds, Count: int64(status.DeadEndsLastWeek)})
	}
	if status.DeprecatedUntil != "" {
		page = append(page, AttentionItemBody{Kind: attentionProtocolEnding, Until: status.DeprecatedUntil})
	}
	return page
}

// certificateAttention is the Network page's problem while the public name has no certificate yet
// (D243 §6, D834 §5); nothing otherwise, and nothing for a server with no public name.
func certificateAttention(system System) attentionPage {
	if certificate := certificateBody(system); certificate == nil || certificate.ExpiresAtMs != nil {
		return nil
	}
	return attentionPage{{Kind: attentionCertificateMissing, IsProblem: true, Name: system.PublicName}}
}

// homePortAttention is the Network page's problem while the house's HTTPS port answers the internet,
// so that nothing counts as at home (D593 §5); nothing otherwise.
func (server *Server) homePortAttention() attentionPage {
	if !server.homePortExposed.Load() {
		return nil
	}
	return attentionPage{{Kind: attentionHomePortExposed, IsProblem: true}}
}

// diskFullItem is a machine whose prepared directory is parked for want of room (D543): a node
// refused a run for its disk, and it clears when the machine's status shows room again, which
// unparks it (nodes.keepStatus). Its usage is the machine's last status, when it has said.
func diskFullItem(dependencies *Dependencies, nodeName string, state jobs.DestinationState) AttentionItemBody {
	item := AttentionItemBody{
		Kind: attentionDiskFull, IsProblem: true, ProblemBeganAtMs: state.Since.UnixMilli(), NodeName: nodeName,
	}
	if facts, found := dependencies.NodeReports.Facts(nodeName); found {
		item.Prepared = preparedBody(facts.Status.PreparedUsage)
	}
	return item
}
