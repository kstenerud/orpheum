// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"context"
	"net/http"

	"github.com/danielgtaylor/huma/v2"

	"github.com/kstenerud/orpheum/internal/core/auth"
	"github.com/kstenerud/orpheum/internal/core/library"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// homeNewestShown is how many of the newest films or series a row of Home shows, a best guess: three
// screens of a Fire TV's row of six, the rest a list's own page away. A justified constant.
const homeNewestShown = 18

// InProgressBody is one row of Continue Watching: a work, and the file of it the person was most
// recently partway through; or of Next Up: an episode, and the file of it its Play plays, from its
// start (position 0, length 0).
type InProgressBody struct {
	ID int64 `json:"id"`
	// Kind is what the work is, so its card keeps the rule of an item with no poster (D496, D498).
	Kind         string `doc:"movie, episode or other" enum:"movie,episode,other" json:"kind"`
	Name         string `json:"name"`
	Year         int64  `json:"year,omitempty"`
	PosterSha256 string `json:"posterSha256,omitempty"`
	// NoPosterStillSha256 is the 16:9 picture its card shows in the top half of the "No poster" card
	// when it has no poster, whatever its kind: a film's as its card in a list picks it, an episode's
	// still where neither it nor its series has a poster, an other video's picture (D498 §1).
	NoPosterStillSha256 string            `doc:"The 16:9 picture shown in the top half of its poster's place when it has no poster: GET /bytes/art/{sourceSha256}/landscape-s.webp" json:"noPosterStillSha256,omitempty"` //nolint:lll // one struct tag
	FileID              int64             `json:"fileId"`
	PositionMs          int64             `json:"positionMs"`
	DurationMs          int64             `doc:"0 when the file's length is unknown, and in Next Up" json:"durationMs"`
	FileName            string            `doc:"Which file it resumes, when two are partway" json:"fileName,omitempty"`
	Episode             *EpisodePlaceBody `json:"episode,omitempty"`
	// Unavailable says why none of its files can be read now; absent when one can (D241 §3).
	Unavailable *UnavailableBody `json:"unavailable,omitempty"`
	IsWatched   bool             `doc:"Whether the person watched it before, and watches it again (D370)" json:"isWatched,omitempty"` //nolint:lll // one struct tag
}

// HomeOutput is the home screen (D188): every row of it in one answer, so the rows come together and
// one poll keeps them (D476, principles §30). Continue Watching first, then Next Up (plans/b1.md §A),
// then the newest films and the newest series, each of the libraries the person keeps on Home (D366
// §5).
type HomeOutput struct {
	Body HomeOutputBody
}

// HomeOutputBody is GET /home's answer, which a start at Home carries too (D723 §1).
type HomeOutputBody struct {
	ContinueWatching []InProgressBody `json:"continueWatching"`
	// NextUp is each series' next episode for the person, where they finished one and are partway
	// through none: library.Browser.NextUpRow.
	NextUp []InProgressBody `json:"nextUp"`
	// NewestFilms and NewestSeries are the newest films and series, newest first, at most 18 of
	// each, as GET /items?sort=added lists them.
	NewestFilms  []ItemEntryBody `maxItems:"18" json:"newestFilms"`
	NewestSeries []ItemEntryBody `maxItems:"18" json:"newestSeries"`
	// LastPlayed is the work the person most recently played, at any place, which the bar shows
	// while nothing plays: library.Browser.LastPlayed (D763). Absent where they played none, or none
	// since they hid it (POST /home/last-played/hide, D766 §5).
	LastPlayed *InProgressBody `json:"lastPlayed,omitempty"`
}

// HideInput hides a work from Continue Watching or Next Up, or undoes that.
type HideInput struct {
	AuthorizationHeader
	ItemID int64 `minimum:"1" path:"id"`
}

func (server *Server) registerHome() {
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "getHome", Method: http.MethodGet, Path: "/home",
		Summary:    "The home screen: what the person is partway through, what is next, the newest films and series",
		Tags:       []string{"Browse"},
		Extensions: callableBy(capabilitySignedIn),
	}, server.getHome)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "markHidden", Method: http.MethodPut, Path: "/items/{id}/hidden",
		Summary:       "Hide a work from Continue Watching or Next Up until its next activity; not a completion (D188)",
		Tags:          []string{tagPlayback},
		DefaultStatus: http.StatusNoContent,
		Extensions:    callableBy(capabilitySignedIn),
	}, server.markHidden)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "unmarkHidden", Method: http.MethodDelete, Path: "/items/{id}/hidden",
		Summary: "Undo hiding a work", Tags: []string{tagPlayback}, DefaultStatus: http.StatusNoContent,
		Extensions: callableBy(capabilitySignedIn),
	}, server.unmarkHidden)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "hideLastPlayed", Method: http.MethodPost, Path: "/home/last-played/hide",
		Summary: "Hide the last thing played, which the bar shows while nothing plays, on every device " +
			"until the person plays anything again (D766 §5)",
		Tags:          []string{tagPlayback},
		DefaultStatus: http.StatusNoContent,
		Extensions:    callableBy(capabilitySignedIn),
	}, server.hideLastPlayed)
	// Marked watched by hand, a work leaves Continue Watching too (D370 §4).
	server.registerWatched()
}

func (server *Server) getHome(ctx context.Context, input *struct{ AuthorizationHeader }) (*HomeOutput, error) {
	dependencies, principal, err := server.requireSignedIn(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	body, err := server.homeBody(ctx, dependencies, principal)
	if err != nil {
		return nil, err
	}
	return &HomeOutput{Body: body}, nil
}

// homeBody is the home screen as principal sees it, GET /home's answer and a start's at Home.
func (server *Server) homeBody(
	ctx context.Context, dependencies *Dependencies, principal auth.Principal,
) (HomeOutputBody, error) {
	if dependencies.Trakt != nil {
		dependencies.Trakt.HomeOpened(principal.UserID) // asks the next tick, never waits on Trakt (D622)
	}
	reach, err := server.homeReach(ctx, dependencies, principal)
	if err != nil {
		return HomeOutputBody{}, err
	}
	rows, err := dependencies.Browser.ContinueWatching(ctx, principal.UserID, reach)
	if err != nil {
		return HomeOutputBody{}, server.libraryError(ctx, "list Continue Watching", err)
	}
	nextUp, err := dependencies.Browser.NextUpRow(ctx, principal.UserID, reach)
	if err != nil {
		return HomeOutputBody{}, server.libraryError(ctx, "list Next Up", err)
	}
	lastPlayed, err := server.lastPlayedShown(ctx, dependencies, principal.UserID, reach)
	if err != nil {
		return HomeOutputBody{}, err
	}
	body := HomeOutputBody{}
	nodeName := server.nodeNamer(ctx, dependencies)
	body.ContinueWatching = inProgressBodies(rows, nodeName)
	body.NextUp = inProgressBodies(nextUp, nodeName)
	if lastPlayed != nil {
		body.LastPlayed = &inProgressBodies([]library.InProgress{*lastPlayed}, nodeName)[0]
	}
	body.NewestFilms, err = server.homeNewest(ctx, dependencies, principal, reach, library.ListFilms)
	if err != nil {
		return HomeOutputBody{}, err
	}
	body.NewestSeries, err = server.homeNewest(ctx, dependencies, principal, reach, library.ListSeries)
	if err != nil {
		return HomeOutputBody{}, err
	}
	return body, nil
}

// lastPlayedShown is the last thing userID played, as the bar offers it while nothing plays: none
// while they have hidden it and played nothing since (D766 §5).
func (server *Server) lastPlayedShown(
	ctx context.Context, dependencies *Dependencies, userID int64, reach auth.Reach,
) (*library.InProgress, error) {
	isHidden, err := dependencies.Preferences.IsLastPlayedHidden(ctx, userID)
	if err != nil {
		return nil, server.logInternalError(ctx, "read whether the last thing played is hidden", err)
	}
	if isHidden {
		return nil, nil //nolint:nilnil // none is shown: Home's lastPlayed is absent
	}
	lastPlayed, err := dependencies.Browser.LastPlayed(ctx, userID, reach)
	if err != nil {
		return nil, server.libraryError(ctx, "read the last thing played", err)
	}
	return lastPlayed, nil
}

// inProgressBodies are rows of Continue Watching or Next Up as GET /home sends them.
func inProgressBodies(rows []library.InProgress, nodeName func(int64) string) []InProgressBody {
	bodies := make([]InProgressBody, 0, len(rows))
	for _, row := range rows {
		bodies = append(bodies, InProgressBody{
			ID: row.ID, Kind: string(row.Kind), Name: row.Name, Year: row.Year,
			PosterSha256: row.PosterSha256, NoPosterStillSha256: row.NoPosterStillSha256,
			FileID: row.FileID, PositionMs: row.PositionMs, DurationMs: row.DurationMs, FileName: row.FileName,
			Episode: episodePlaceBody(row.Episode), Unavailable: unavailableBody(row.Unreadable, nodeName),
			IsWatched: row.IsWatched,
		})
	}
	return bodies
}

// homeNewest is a row of Home's newest of kind, ListFilms or ListSeries, of the libraries reach holds.
func (server *Server) homeNewest(
	ctx context.Context, dependencies *Dependencies, principal auth.Principal, reach auth.Reach, kind library.ListKind,
) ([]ItemEntryBody, error) {
	page, err := dependencies.Browser.List(ctx, library.ListQuery{
		Kinds: []library.ListKind{kind}, Sort: library.SortAdded, Limit: homeNewestShown, Reach: reach,
		UserID: principal.UserID,
	})
	if err != nil {
		return nil, server.libraryError(ctx, "list Home's newest "+string(kind), err)
	}
	nodeName := server.nodeNamer(ctx, dependencies)
	entries := make([]ItemEntryBody, 0, len(page.Entries))
	for _, entry := range page.Entries {
		entries = append(entries, itemEntryBody(entry, nodeName))
	}
	return entries, nil
}

func (server *Server) markHidden(ctx context.Context, input *HideInput) (*struct{}, error) {
	dependencies, principal, err := server.requireSignedInReachingItem(ctx, input.Authorization, input.ItemID,
		server.playbackError)
	if err != nil {
		return nil, err
	}
	if err := dependencies.Playback.Hide(ctx, principal.UserID, input.ItemID); err != nil {
		return nil, server.playbackError(ctx, "hide an item", err)
	}
	return &struct{}{}, nil
}

// hideLastPlayed keeps that the person hid their last thing played, and tells every page of theirs,
// each of which reads Home again, so the bar of every device leaves it out (D766 §5).
func (server *Server) hideLastPlayed(ctx context.Context, input *struct{ AuthorizationHeader }) (*struct{}, error) {
	dependencies, principal, err := server.requireSignedIn(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	if err := dependencies.Preferences.HideLastPlayed(ctx, principal.UserID); err != nil {
		return nil, server.logInternalError(ctx, "hide the last thing played", err)
	}
	dependencies.Live.TellLastPlayedChanged(principal.UserID)
	return &struct{}{}, nil
}

func (server *Server) unmarkHidden(ctx context.Context, input *HideInput) (*struct{}, error) {
	dependencies, principal, err := server.requireSignedIn(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	if err := dependencies.Playback.Unhide(ctx, principal.UserID, input.ItemID); err != nil {
		return nil, server.playbackError(ctx, "unhide an item", err)
	}
	return &struct{}{}, nil
}

// showLastPlayedOnFirstPlay shows userID's last thing played again as a playback of theirs first plays,
// hidden by the bar's × until then, and tells their devices (D766 §5). The playback the × closed played
// before it, so its late reports never bring it back. A failure is logged: the report is kept.
func (server *Server) showLastPlayedOnFirstPlay(ctx context.Context, dependencies *Dependencies, userID int64) {
	if userID == 0 {
		return
	}
	wasHidden, err := dependencies.Preferences.ShowLastPlayed(ctx, userID)
	if err != nil {
		// The report is kept: only the bar's last thing played stays hidden until the next play.
		server.logger.WarnContext(ctx, "could not show the last thing played again",
			slogx.EventKey, "lastPlayedNotShown", logKeyUserID, userID, "err", err)
		return
	}
	if wasHidden {
		dependencies.Live.TellLastPlayedChanged(userID)
	}
}
