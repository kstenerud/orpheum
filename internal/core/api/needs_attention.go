// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"context"
	"fmt"
	"net/http"

	"github.com/danielgtaylor/huma/v2"

	"github.com/kstenerud/orpheum/internal/core/discovery"
	"github.com/kstenerud/orpheum/internal/core/identify"
)

// attentionListedAtMost bounds each list /needs-attention answers, so one library read badly makes
// no unbounded answer: a justified constant, a bound on one admin's page, its list's count field
// saying how many there are in all (D432 §4).
const attentionListedAtMost = 100

// NeedsAttentionOutput is GET /needs-attention's answer.
type NeedsAttentionOutput struct {
	Body NeedsAttentionBody
}

// NeedsAttentionBody counts what needs an admin: library folders and disks offline, scans whose
// removals wait for them, and what scans could not read (D231 §7, D277 §2–§3). The status tray's
// warning sign shows while any is counted, and leads to the page that lists them (D280).
type NeedsAttentionBody struct {
	// RootCount and DiskCount are how many library folders, and disks mounted inside one, are
	// offline, as the System page lists them.
	RootCount int `json:"rootCount"`
	DiskCount int `json:"diskCount"`
	// WaitingRootCount is how many library folders' scans wait for the admin before removing
	// files; UnreadCount how many files and folders scans could not read (D277).
	WaitingRootCount int `json:"waitingRootCount"`
	UnreadCount      int `json:"unreadCount"`
	// MatchCount is how many films and series wait for the admin to choose their match, among
	// several or after none was found, as "Needs a match" lists them (the owner, 2026-10-13:
	// "Needs a match should show up as one of the things under the exclamation point tray icon").
	MatchCount int `json:"matchCount"`
	// SeriesReadWrongly are the series some of whose episodes have no number though no specials
	// or extras folder holds them: their files' names were likely read wrongly (D306 §6). At most
	// 100 are listed; SeriesReadWronglyCount is how many there are in all (D432 §4).
	SeriesReadWrongly      []SeriesReadWronglyBody `maxItems:"100" json:"seriesReadWrongly"`
	SeriesReadWronglyCount int                     `json:"seriesReadWronglyCount"`
	// FilmsWithoutSound are the films whose video file holds no sound track, a video-only download
	// (the owner, 2026-11-02: "videos without sound should be included in the list of problem films").
	// At most 100 are listed; FilmsWithoutSoundCount is how many there are in all (D432 §4).
	FilmsWithoutSound      []FilmWithoutSoundBody `maxItems:"100" json:"filmsWithoutSound"`
	FilmsWithoutSoundCount int                    `json:"filmsWithoutSoundCount"`
	// RescansGivenUp are the libraries whose rescan gave up, their files changing every time they
	// were read, until a later rescan of each finishes (the owner, 2026-11-13). At most 100 are
	// listed, one a library.
	RescansGivenUp []RescanGivenUpBody `maxItems:"100" json:"rescansGivenUp,omitempty"`
	// UnknownFailureAlertCount is how many kinds of work have their alert raised, failures of
	// unknown cause piling up (D509 §2), as GET /unknown-failures/alerts lists them: the warning
	// sign shows while any is, leading to the page that lists the failures (D517 §2).
	UnknownFailureAlertCount int `json:"unknownFailureAlertCount"`
	// FailedFilesUnseenCount is how many files that failed the asking admin has not looked at: the
	// list of them is its own page, and looking at it clears the count (D583).
	FailedFilesUnseenCount int `json:"failedFilesUnseenCount,omitempty"`
	// StoodAsideAtMs is when the discovery refused this server as a copy of another that serves, so
	// that it asks no more until an admin asks again (D437 §3, §4); 0 while it asks.
	StoodAsideAtMs int64 `json:"stoodAsideAtMs"`
	// CopyRefusedFrom and CopyRefusedAt are where and when a copy of this server last tried to
	// start, refused because this one serves (D437 §4); empty and 0 while none has.
	CopyRefusedFrom string `json:"copyRefusedFrom"`
	CopyRefusedAtMs int64  `json:"copyRefusedAtMs"`
	// RekeyEquivocatedAtMs is when this server found its key changed twice from the same old key, one
	// change not made here (D618 §3); 0 while none is found.
	RekeyEquivocatedAtMs int64 `json:"rekeyEquivocatedAtMs"`
	// Pages is everything that needs an admin by the page it is fixed on, each item with where it
	// links (D538 §12): beside the counts above, not in their place, so the tray and every client
	// reading them answers as it did. It reads what the System, Update and Network pages read, so
	// it is absent when any of that cannot be read, the counts still answering.
	Pages *AttentionPagesBody `json:"pages,omitempty"`
	// AttentionCount is how many things need the admin in all, as the navigation's Attention says it
	// and the shell's read carries it, by the one rule of attentionCountOf (D723 §7). The client reads
	// it and counts for itself only a server's answer from before it, which has none: so the schema
	// leaves it optional, though this server always sends it.
	AttentionCount int `doc:"How many things need the admin in all, as the navigation says it" json:"attentionCount" required:"false"` //nolint:lll // one struct tag
}

// SeriesReadWronglyBody is a series some of whose episodes' file names were likely read wrongly.
type SeriesReadWronglyBody struct {
	SeriesID      int64  `json:"seriesId"`
	Name          string `json:"name"`
	UnplacedCount int    `doc:"How many of its episodes have no number outside a specials or extras folder" json:"unplacedCount"` //nolint:lll // one struct tag
}

// RescanGivenUpBody is a library whose rescan gave up.
type RescanGivenUpBody struct {
	LibraryID   int64  `json:"libraryId"`
	Name        string `json:"name"`
	GivenUpAtMs int64  `doc:"When it gave up, in Unix milliseconds" json:"givenUpAtMs"`
}

// FilmWithoutSoundBody is a film whose video file has no sound track.
type FilmWithoutSoundBody struct {
	ItemID int64  `json:"itemId"`
	Name   string `json:"name"`
}

func (server *Server) registerNeedsAttention() {
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "getNeedsAttention", Method: http.MethodGet, Path: "/needs-attention",
		Summary:    "How many folders and disks are offline, wait for the admin or could not be read (D280)",
		Tags:       []string{tagRunningIt},
		Extensions: callableBy(capabilityAdmin),
	}, server.getNeedsAttention)
}

func (server *Server) getNeedsAttention(
	ctx context.Context, input *AuthorizationHeader,
) (*NeedsAttentionOutput, error) {
	dependencies, principal, err := server.requireAdmin(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	return server.needsAttention(ctx, dependencies, principal.UserID)
}

// needsAttention is what needs the admin userID, as GET /needs-attention and an admin's shell read
// of /me say it (D476): the same for every admin but for the files that failed, which each admin
// looks at for themselves (D583).
func (server *Server) needsAttention(
	ctx context.Context, dependencies *Dependencies, userID int64,
) (*NeedsAttentionOutput, error) {
	offline, err := dependencies.Libraries.Offline(ctx)
	if err != nil {
		return nil, server.libraryError(ctx, "list what is offline", err)
	}
	waiting, err := dependencies.Libraries.Waiting(ctx)
	if err != nil {
		return nil, server.libraryError(ctx, "list what waits for the admin", err)
	}
	unread, err := dependencies.Libraries.UnreadPaths(ctx)
	if err != nil {
		return nil, server.libraryError(ctx, "list what could not be read", err)
	}
	output := &NeedsAttentionOutput{}
	if dependencies.Discovery != nil {
		addOneCopyWarnings(output, dependencies.Discovery.Status())
	}
	for _, missing := range offline {
		if missing.MountPath == "" {
			output.Body.RootCount++
		} else {
			output.Body.DiskCount++
		}
	}
	output.Body.WaitingRootCount, output.Body.UnreadCount = len(waiting), len(unread)
	output.Body.MatchCount, err = dependencies.Chooser.WaitingForAPerson(ctx)
	if err != nil {
		return nil, server.libraryError(ctx, "count what needs a match", err)
	}
	unplaced, err := dependencies.Chooser.SeriesWithUnplacedEpisodes(ctx)
	if err != nil {
		return nil, server.libraryError(ctx, "find the series read wrongly", err)
	}
	output.Body.SeriesReadWronglyCount = len(unplaced)
	unplaced = unplaced[:min(len(unplaced), attentionListedAtMost)]
	output.Body.SeriesReadWrongly = make([]SeriesReadWronglyBody, 0, len(unplaced))
	for _, series := range unplaced {
		output.Body.SeriesReadWrongly = append(output.Body.SeriesReadWrongly, SeriesReadWronglyBody{
			SeriesID: series.SeriesID, Name: series.SeriesName, UnplacedCount: series.FileCount,
		})
	}
	silent, silentTotal, err := dependencies.Chooser.FilmsWithoutSound(ctx)
	if err != nil {
		return nil, server.libraryError(ctx, "find the films with no sound", err)
	}
	output.Body.FilmsWithoutSoundCount = silentTotal
	silent = silent[:min(len(silent), attentionListedAtMost)]
	output.Body.FilmsWithoutSound = make([]FilmWithoutSoundBody, 0, len(silent))
	for _, film := range silent {
		output.Body.FilmsWithoutSound = append(output.Body.FilmsWithoutSound,
			FilmWithoutSoundBody{ItemID: film.TitleID, Name: film.Name})
	}
	if err := addRescansGivenUp(ctx, output, dependencies.Rescans); err != nil {
		return nil, server.libraryError(ctx, "list the rescans given up", err)
	}
	if failuresErr := server.addFailures(ctx, dependencies, userID, &output.Body); failuresErr != nil {
		return nil, failuresErr
	}
	output.Body.Pages = server.attentionPages(ctx, dependencies, &output.Body,
		attentionPlaces{offline: offline, waiting: waiting, unread: unread})
	output.Body.AttentionCount = attentionCountOf(&output.Body)
	return output, nil
}

// attentionCountOf is how many things body says need the admin, as the navigation's Attention says
// it and the shell's read carries it (D722 §8, D723 §5): the items of every page; where the pages could
// not be read, the counts beside them, a warning of a copy as one more. GET /needs-attention carries it
// too, so the client counts for itself only a server's answer from before it (D723 §7, attention-count.ts).
func attentionCountOf(body *NeedsAttentionBody) int {
	if pages := body.Pages; pages != nil {
		count := 0
		for _, page := range []*AttentionPageBody{
			pages.TitlesToCheck, pages.LibrarySetup, pages.Settings, pages.System, pages.Network, pages.Update,
		} {
			if page != nil {
				count += page.ItemCount
			}
		}
		return count
	}
	count := body.RootCount + body.DiskCount + body.WaitingRootCount + body.UnreadCount + body.MatchCount +
		body.SeriesReadWronglyCount + body.FilmsWithoutSoundCount + len(body.RescansGivenUp) +
		body.UnknownFailureAlertCount
	if body.StoodAsideAtMs > 0 || body.CopyRefusedAtMs > 0 || body.RekeyEquivocatedAtMs > 0 {
		count++
	}
	return count
}

// addFailures counts into body the kinds of work whose failures of unknown cause alert, and the files
// that failed since the admin userID last looked (D583 §3).
func (server *Server) addFailures(
	ctx context.Context, dependencies *Dependencies, userID int64, body *NeedsAttentionBody,
) error {
	if dependencies.UnknownFailures != nil {
		alerts, err := dependencies.UnknownFailures.Alerts(ctx)
		if err != nil {
			return server.logInternalError(ctx, "count the unknown failures' alerts", err)
		}
		body.UnknownFailureAlertCount = len(alerts)
	}
	unseen, err := server.failedFilesUnseen(ctx, dependencies, userID)
	body.FailedFilesUnseenCount = unseen
	return err
}

// addRescansGivenUp lists into output the libraries whose rescan gave up (the owner, 2026-11-13).
func addRescansGivenUp(ctx context.Context, output *NeedsAttentionOutput, rescans *identify.Rescans) error {
	if rescans == nil {
		return nil
	}
	given, err := rescans.GivenUp(ctx)
	if err != nil {
		return fmt.Errorf("list them: %w", err)
	}
	for _, library := range given[:min(len(given), attentionListedAtMost)] {
		output.Body.RescansGivenUp = append(output.Body.RescansGivenUp, RescanGivenUpBody{
			LibraryID: library.LibraryID, Name: library.LibraryName, GivenUpAtMs: library.GivenUpAt,
		})
	}
	return nil
}

// addOneCopyWarnings puts the discovery's warnings of a copy into output, as the System page shows
// them: this core refused as a copy of another that serves, and a copy of it refused (D437 §4); and
// its key changed by a copy of an old one (D618 §3).
func addOneCopyWarnings(output *NeedsAttentionOutput, status discovery.Status) {
	standing := discoveryStatusBody(status)
	output.Body.StoodAsideAtMs = standing.StoodAsideAtMs
	output.Body.CopyRefusedFrom, output.Body.CopyRefusedAtMs = standing.CopyRefusedFrom, standing.CopyRefusedAtMs
	output.Body.RekeyEquivocatedAtMs = standing.RekeyEquivocatedAtMs
}
