// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"slices"

	"github.com/danielgtaylor/huma/v2"

	"github.com/kstenerud/orpheum/internal/core/auth"
	"github.com/kstenerud/orpheum/internal/core/library"
	"github.com/kstenerud/orpheum/internal/core/live"
	"github.com/kstenerud/orpheum/internal/core/together"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// StartCastInput is a casting session from the asking device to another of the person's, connected
// now (D337, D364), with the video the asking device plays, if any, which moves to it (D364 §1).
type StartCastInput struct {
	AuthorizationHeader
	Body struct {
		ToDeviceID int64 `doc:"Another of one's own devices, connected now" json:"toDeviceId" minimum:"1"`
		CastItem
		// IsPaused is whether the sender's film stood paused, so the receiver opens it paused at
		// positionMs, waiting for a play (the owner, 2026-11-08).
		IsPaused bool `doc:"Whether the receiver opens the film paused at positionMs, as the sender had it" json:"isPaused,omitempty" required:"false"` //nolint:lll // one struct tag
		// TogetherCredential is the Watch Together membership the asking page holds as a guest, whose
		// part in the session the receiver takes, following the group (D371 §4); absent, the person's
		// own part, the session they host first.
		TogetherCredential string `doc:"The membership this page holds as a Watch Together guest, whose part the receiver takes" json:"togetherCredential,omitempty" maxLength:"100" required:"false"` //nolint:lll // one struct tag
	}
}

// CastItem is what a cast plays: an item's file from a position, or, with no fileId, nothing, its receiver
// ready for the next (D364 §5).
type CastItem struct {
	FileID int64 `doc:"What to play; absent, nothing, the receiver ready for the next" json:"fileId,omitempty" minimum:"1" required:"false"` //nolint:lll // one struct tag
	// ItemID is the title the person opened the file from: one file filed both as a film and as an
	// episode plays as the one opened, whose Up next the cast moves on by (B0 question 20).
	ItemID int64 `doc:"The title the file was opened from, which it plays as where it is filed as that one; absent for the title it is filed as first" json:"itemId,omitempty" minimum:"0" required:"false"` //nolint:lll // one struct tag
	// PositionMs is where the sender stood; absent, the receiver starts where the person left the
	// film.
	PositionMs *int64 `doc:"Where to start, in ms; absent, where the person left the film" json:"positionMs,omitempty" minimum:"0" required:"false"` //nolint:lll // one struct tag
}

// CastBody is one cast as one of its devices sees it, with a credential of its own for the session
// the cast is in, which its hello carries (D88), and that session's id: a page that sends the pair
// back is handed the same credential while the cast stays in it (HandCast).
type CastBody struct {
	CastID int64 `json:"castId"`
	// IsSender is whether the asking device cast it, and so is its remote; else it receives.
	IsSender bool `json:"isSender"`
	// IsAccepted is whether its receiver took it, asking nothing (D468 §1).
	IsAccepted           bool   `json:"isAccepted"`
	FileID               int64  `doc:"What plays, 0 for nothing, the receiver ready (D364 §5)" json:"fileId"`
	ItemID               int64  `doc:"The item the film is, 0 for none" json:"itemId"`
	ItemName             string `json:"itemName"`
	DurationMs           int64  `doc:"How long the film plays, 0 when unknown" json:"durationMs"`
	SenderDeviceID       int64  `json:"senderDeviceId"`
	SenderName           string `json:"senderName"`
	ReceiverDeviceID     int64  `json:"receiverDeviceId"`
	ReceiverName         string `json:"receiverName"`
	MembershipCredential string `doc:"What this device's session socket says hello with" json:"membershipCredential"`
	SessionID            int64  `doc:"The session the credential was made for, which a page keeping it sends back with it (Orpheum-Cast-Memberships)" json:"sessionId,omitempty" required:"false"`                                                            //nolint:lll // one struct tag
	PositionMs           int64  `doc:"Where the cast stands now, for a device coming back to it (D555 §4); none for 0" json:"positionMs,omitempty" required:"false"`                                                                                          //nolint:lll // one struct tag
	IsPlaying            bool   `doc:"Whether it plays now rather than stands paused or stopped, for a device coming back to it" json:"isPlaying,omitempty" required:"false"`                                                                                 //nolint:lll // one struct tag
	CastState            string `doc:"What state the cast is in, as its castee says, for a device coming back to it (D555 §4): starting, waitingForOK (D468 §2) or running" enum:"starting,waitingForOK,running" json:"castState,omitempty" required:"false"` //nolint:lll // one struct tag
}

// StartCastOutput is the cast started, as its sender sees it.
type StartCastOutput struct {
	Body CastBody
}

// MyCastsOutput is every cast the asking device sends or receives.
type MyCastsOutput struct {
	Body struct {
		Casts []CastBody `json:"casts"`
	}
}

// EndCastInput ends a cast the asking device sends or receives, saying why.
type EndCastInput struct {
	AuthorizationHeader
	CastID int64 `minimum:"1" path:"id"`
	Body   struct {
		Reason     string `doc:"takenBack on the receiver, stopped on the remote, declined or unanswered as the receiver was asked (D358), receiverRefusedForVersion by the receiver alone as the core refused its hello for its version (D675 §9), receiverTakenByAnother by the receiver alone as it takes another sender's cast in its place (D804), receiverCastOnward by the receiver alone as it casts the film onward (D809); no receiver takes the cast over (D446 §4), and a castee unheard is the server's end alone, no sender's (D555 §3)" enum:"takenBack,stopped,declined,unanswered,receiverRefusedForVersion,receiverTakenByAnother,receiverCastOnward" json:"reason"` //nolint:lll // one struct tag
		PositionMs *int64 `doc:"Where its film stood as the receiver ended the cast, in ms, told to the cast's remote with its end to take the film back from (D675 §9); its receiver's word alone" json:"positionMs,omitempty" minimum:"0" required:"false"`                                                                                                                                                                                                                                                                                                                                                                                                                          //nolint:lll // one struct tag
		IsPaused   bool   `doc:"Whether its film stood paused there, with positionMs alone" json:"isPaused,omitempty" required:"false"`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                //nolint:lll // one struct tag
	}
}

// EndCastOutput is where the cast stood as it ended, for the remote to offer to play from there
// (plans/cast-to-device.md §9 Q5).
type EndCastOutput struct {
	Body struct {
		PositionMs *int64 `doc:"Where its film stood, in ms; absent where the cast played nothing and was handed nothing, never 0 for unknown (D752 §13)" json:"positionMs,omitempty" required:"false"` //nolint:lll // one struct tag
		IsPlaying  bool   `json:"isPlaying"`
	}
}

func (server *Server) registerCasts() {
	tags := []string{tagUsers}
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "startCast", Method: http.MethodPost, Path: "/me/casts",
		Summary: "Start casting from this device to another of one's own, connected now (D337, D364)",
		Tags:    tags, DefaultStatus: http.StatusCreated,
		Extensions: callableBy(capabilitySignedIn),
	}, server.startCast)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "playInCast", Method: http.MethodPost, Path: "/me/casts/{id}/play",
		Summary:    "Play a film on a cast's receiver, or nothing, the receiver ready for the next (D364 §3, §5)",
		Tags:       tags,
		Extensions: callableBy(capabilitySignedInOrGuest),
	}, server.playInCast)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "acceptCast", Method: http.MethodPost, Path: "/me/casts/{id}/accept",
		Summary: "Say Use, on its receiver, to a cast it was asked about (D364 §2)", Tags: tags,
		Extensions: callableBy(capabilitySignedInOrGuest),
	}, server.acceptCast)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "listMyCasts", Method: http.MethodGet, Path: "/me/casts",
		Summary: "The casts this device sends or receives, each with a credential for it", Tags: tags,
		Extensions: callableBy(capabilitySignedIn),
	}, server.listMyCasts)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "endCast", Method: http.MethodPost, Path: "/me/casts/{id}/end",
		Summary: "End a cast this device sends or receives, and say where it stood", Tags: tags,
		Extensions: callableBy(capabilitySignedInOrGuest),
	}, server.endCast)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "moveCastOn", Method: http.MethodPost, Path: "/me/casts/{id}/next",
		Summary: "Move a cast this device sends or receives on to what plays after its film, the next " +
			"episode, which its receiver is handed (plans/up-next.md)",
		Tags:       tags,
		Extensions: callableBy(capabilitySignedInOrGuest),
	}, server.moveCastOn)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "moveCastBack", Method: http.MethodPost, Path: "/me/casts/{id}/previous",
		Summary: "Move a cast this device sends or receives back to what plays before its film, the " +
			"previous episode, which its receiver is handed (D471 §1)",
		Tags:       tags,
		Extensions: callableBy(capabilitySignedInOrGuest),
	}, server.moveCastBack)
}

// MoveCastOnInput moves a cast the asking device sends or receives on to its film's next episode, or
// back to its previous.
type MoveCastOnInput struct {
	AuthorizationHeader
	CastMembershipsHeader
	CastID int64 `minimum:"1" path:"id"`
}

// moveCastOn moves a cast on to what plays after its film for its person (GET /files/{id}/up-next):
// the receiver is handed the cast again with it, from 0:00, even an episode the person left partway
// through, as the player's own next plays it (the owner, 2026-12-04), and the remote reads it from
// the answer or, told by the cast's session that another film plays, from GET /me/casts. A film with
// nothing after it, or whose next episode cannot be read now, is a conflict; the cast goes on as it
// was. A guest receiver moves its own cast on as any receiver does, the registry giving it that cast
// alone (D471 §1, D465 §2).
func (server *Server) moveCastOn(ctx context.Context, input *MoveCastOnInput) (*StartCastOutput, error) {
	return server.moveCast(ctx, input, castMoveOn)
}

// moveCastBack is moveCastOn to what plays before the cast's film, its previous episode (D407 §2):
// the receiver's ⏮, which a guest receiver takes for its own cast too (D471 §1).
func (server *Server) moveCastBack(ctx context.Context, input *MoveCastOnInput) (*StartCastOutput, error) {
	return server.moveCast(ctx, input, castMoveBack)
}

// castMove is which way a cast moves along its film's sequence, named as its refusals are logged.
type castMove string

const (
	castMoveOn   castMove = "moveOn"
	castMoveBack castMove = "moveBack"
)

// moveCast moves the cast input names, one the asking device sends or receives, on or back along its
// film's sequence for its person, as moveCastOn says.
func (server *Server) moveCast(ctx context.Context, input *MoveCastOnInput, way castMove) (*StartCastOutput, error) {
	dependencies, principal, err := server.requireSignedInOrGuest(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	request := string(way)
	casts := dependencies.Live.CastsOf(principal.UserID, principal.DeviceID)
	index := slices.IndexFunc(casts, func(each live.Cast) bool { return each.ID == input.CastID })
	if index < 0 {
		return nil, server.castRefused(ctx, principal, request, live.ErrNoCast, "castId", input.CastID)
	}
	cast := casts[index]
	handed, err := dependencies.Together.CastHandedOf(cast.ID, principal.UserID)
	if err != nil {
		return nil, server.castRefused(ctx, principal, request, live.ErrNoCast, "castId", input.CastID)
	}
	member, err := server.castMovesTo(ctx, dependencies, principal,
		library.Opened{FileID: handed.Film.FileID, TitleID: handed.Film.ItemID}, way)
	if err != nil {
		return nil, err
	}
	if err = dependencies.Browser.ReachFile(ctx, principal.Reach, member.FileID); err != nil {
		return nil, server.playbackError(ctx, "reach a file", err)
	}
	work, err := dependencies.Browser.WorkOfFile(ctx, principal.Reach,
		library.Opened{FileID: member.FileID, TitleID: member.TitleID})
	if err != nil {
		return nil, server.libraryError(ctx, "read what a cast plays", err)
	}
	film := together.CastFilm{
		FileID: member.FileID, ItemID: work.TitleID, ItemName: work.Name, DurationMs: work.DurationMs,
	}
	startMs := int64(0) // at 0:00, wherever the person left it (the owner, 2026-12-04)
	if err = dependencies.Together.CastPuts(ctx, cast.ID, principal.UserID, film, &startMs, false); err != nil {
		// ended as it moved
		return nil, server.castRefused(ctx, principal, request, live.ErrNoCast, "castId", input.CastID)
	}
	moved, err := dependencies.Live.Play(principal.UserID, principal.DeviceID, cast.ID)
	if err != nil {
		return nil, server.castRefused(ctx, principal, request, err, "castId", input.CastID)
	}
	body, err := server.castBodyFor(dependencies, moved, principal, castMemberships(input.CastMemberships))
	if err != nil {
		// ended as it moved
		return nil, server.castRefused(ctx, principal, request, live.ErrNoCast, "castId", input.CastID)
	}
	server.logger.InfoContext(ctx, "cast: a cast moved along its sequence",
		slogx.EventKey, "castSequenceMoved", "castId", moved.ID,
		logKeyUserID, moved.UserID, "by", principal.DeviceID, logKeyFileID, film.FileID, "way", request)
	return &StartCastOutput{Body: body}, nil
}

// castMovesTo is the member a cast of the opened file, as the title the cast holds it as, moves to,
// way along its sequence for its person: a conflict where none is there, or it cannot be read now.
func (server *Server) castMovesTo(
	ctx context.Context, dependencies *Dependencies, principal auth.Principal, opened library.Opened, way castMove,
) (library.NextUp, error) {
	neighbours, err := dependencies.Browser.NeighboursOf(ctx, principal.Reach, principal.UserID, opened)
	if err != nil {
		return library.NextUp{}, server.libraryError(ctx, "read what plays after a cast's film and before it", err)
	}
	member := neighbours.Previous
	if way == castMoveOn {
		member = nil
		if neighbours.Next != nil {
			member = &neighbours.Next.NextUp
		}
	}
	if member == nil || member.Unreadable != nil {
		return library.NextUp{}, newError(http.StatusConflict, CodeConflict,
			"nothing that can be read now plays there after or before this film")
	}
	return *member, nil
}

// startCast starts casting from the asking device to another of the person's, connected now, which
// is handed it on its live connection: the cast plays in the sender device's own session in Watch
// Together's hub, the receiver joined to it and the sender commanding (D88, D337, D841), playing the
// video given, if any, and every one the person plays after it until it ends (D364). The last cast to
// a receiver wins: the one it showed ends, its sender told another device took it over (D867 §8). One
// that casts to the asker, directly or through others, is not its target, casting_here; the cast the
// sender controlled before ends, as stopped (D337 §6).
func (server *Server) startCast(ctx context.Context, input *StartCastInput) (*StartCastOutput, error) {
	dependencies, principal, err := server.requireSignedIn(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	if principal.DeviceID == 0 {
		return nil, invalidRequestAt(http.StatusUnprocessableEntity, "body", "this sign-in has no device to cast from")
	}
	senderName, receiverName, err := server.castNames(ctx, dependencies, principal, input.Body.ToDeviceID)
	if err != nil {
		return nil, err
	}
	film, err := server.castFilmOf(ctx, dependencies, principal, input.Body.opened())
	if err != nil {
		return nil, err
	}
	opened, err := dependencies.Together.OpenCast(ctx,
		together.Person{UserID: principal.UserID, Name: principal.Name}, input.Body.TogetherCredential,
		principal.DeviceID, input.Body.ToDeviceID)
	if err != nil {
		return nil, server.logInternalError(ctx, "open a cast", err)
	}
	if film.FileID == 0 && opened.TogetherSessionID != 0 {
		film = server.sessionsFilm(ctx, dependencies, principal, opened.CastID)
	}
	startMs, err := server.castStartOf(ctx, dependencies, principal, film, input.Body.PositionMs)
	if err != nil {
		return nil, err
	}
	//nolint:errcheck // just opened: one ended meanwhile is gone from the hub, its body empty
	_ = dependencies.Together.CastPuts(ctx, opened.CastID, principal.UserID, film, startMs, input.Body.IsPaused)
	cast := live.Cast{
		ID: opened.CastID, UserID: principal.UserID, SenderDeviceID: principal.DeviceID,
		ReceiverDeviceID: input.Body.ToDeviceID, SenderName: senderName, ReceiverName: receiverName,
	}
	// The receiver's credential and the session it was made for, which its every hand keeps while the
	// cast stays in it.
	cast, left, err := dependencies.Live.Cast(cast, live.Hand{
		Credential: opened.Receiver.Credential, Session: live.Session{ID: opened.Receiver.SessionID},
	})
	if err != nil {
		//nolint:errcheck // just opened, it ends
		_ = dependencies.Together.EndCast(ctx, opened.CastID, principal.UserID, together.CastStopped)
		return nil, server.castRefused(ctx, principal, "start", err, "to", input.Body.ToDeviceID)
	}
	for _, each := range left { // the sender went on to another receiver, or the receiver to this cast
		reason := together.CastStopped
		if each.IsTakenOver(cast) {
			reason = together.CastReceiverTakenByAnother // its sender told another device took over (D867 §8)
		}
		//nolint:errcheck // gone is ended
		_ = dependencies.Together.EndCast(ctx, each.ID, principal.UserID, reason)
	}
	server.logger.InfoContext(ctx, "cast: a device cast to another",
		slogx.EventKey, "castStarted", "castId", cast.ID, logKeyUserID, cast.UserID,
		"from", cast.SenderDeviceID, "to", cast.ReceiverDeviceID, logKeyFileID, film.FileID, "left", len(left))
	handed, _ := dependencies.Together.CastHandedOf(cast.ID, principal.UserID) //nolint:errcheck // as it began
	sent := together.CastHand{Credential: opened.SenderCredential, CastSession: opened.Receiver.CastSession}
	return &StartCastOutput{Body: castBodyOf(cast, handed, principal.DeviceID, sent)}, nil
}

// opened is the file a cast is to play, as the title it was opened from.
func (item CastItem) opened() library.Opened {
	return library.Opened{FileID: item.FileID, TitleID: item.ItemID}
}

// sessionsFilm is the film the Watch Together session the cast castID is a part in plays, for a cast
// from a page that names none (D555 §2): the castee plays the session's film, as the member's
// playing device, never a black screen waiting for one. A film the person cannot reach by their own
// rights, a guest's in their host's library, is named by its ids alone: the castee plays it by the
// membership (D246 §3).
func (server *Server) sessionsFilm(
	ctx context.Context, dependencies *Dependencies, principal auth.Principal, castID int64,
) together.CastFilm {
	played := dependencies.Together.CastPlays(castID, principal.UserID)
	if played.FileID == 0 {
		return together.CastFilm{}
	}
	opened := library.Opened{FileID: played.FileID, TitleID: played.ItemID}
	film, err := server.castFilmOf(ctx, dependencies, principal, opened)
	if err != nil {
		return together.CastFilm{FileID: played.FileID, ItemID: played.ItemID}
	}
	return film
}

// castStartOf is where a cast starts film: positionMs, where the sender asked; absent, a Resume, where
// the person left it, read here, so the cast and its sender's way back stand there from the start, not
// at 0 until the castee says (D752 §13); none for no film.
func (server *Server) castStartOf(
	ctx context.Context, dependencies *Dependencies, principal auth.Principal, film together.CastFilm,
	positionMs *int64,
) (*int64, error) {
	if positionMs != nil || film.FileID == 0 {
		return positionMs, nil
	}
	resumeMs, err := dependencies.Playback.ResumePositionMs(ctx, principal.UserID, film.FileID, film.DurationMs)
	if err != nil {
		return nil, server.logInternalError(ctx, "read where a cast's film resumes", err)
	}
	return &resumeMs, nil
}

// castFilmOf is the opened file as a cast plays it, as the title it was opened from, which the
// person must reach; nothing, the receiver ready, for 0 (D364 §5).
func (server *Server) castFilmOf(
	ctx context.Context, dependencies *Dependencies, principal auth.Principal, opened library.Opened,
) (together.CastFilm, error) {
	fileID := opened.FileID
	if fileID == 0 {
		return together.CastFilm{}, nil
	}
	if err := dependencies.Browser.ReachFile(ctx, principal.Reach, fileID); err != nil {
		return together.CastFilm{}, server.playbackError(ctx, "reach a file", err)
	}
	work, err := dependencies.Browser.WorkOfFile(ctx, principal.Reach, opened)
	if err != nil {
		return together.CastFilm{}, server.libraryError(ctx, "read what a cast plays", err)
	}
	return together.CastFilm{
		FileID: fileID, ItemID: work.TitleID, ItemName: work.Name, DurationMs: work.DurationMs,
	}, nil
}

// PlayInCastInput plays a film on a cast's receiver, the asking device its sender or its receiver.
type PlayInCastInput struct {
	AuthorizationHeader
	CastMembershipsHeader
	CastID int64 `minimum:"1" path:"id"`
	Body   CastItem
}

// playInCast plays a film on a cast's receiver, which is handed the cast again with it: whatever the
// person plays on the sender while the cast lasts (D364 §3). With no film the receiver plays nothing,
// ready for the next, the cast's group stopped so the next is put on afresh: the remote's "Play on
// this device instead" (§4) and a film's end with nothing after it (§5). A guest receiver plays
// nothing in its own cast alone, at its film's end, as any receiver does, so a Google Cast device
// cast to under a grant waits ready too (the question D515 answers); a film it plays its sender puts
// on.
func (server *Server) playInCast(ctx context.Context, input *PlayInCastInput) (*StartCastOutput, error) {
	dependencies, principal, err := server.requireSignedInOrGuest(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	if principal.IsGuestReceiver() {
		if input.Body.FileID != 0 {
			return nil, errGuestReceiver
		}
		casts := dependencies.Live.CastsOf(principal.UserID, principal.DeviceID)
		if !slices.ContainsFunc(casts, func(each live.Cast) bool { return each.ID == input.CastID }) {
			return nil, server.castRefused(ctx, principal, "play", live.ErrNoCast, "castId", input.CastID)
		}
	}
	film, err := server.castFilmOf(ctx, dependencies, principal, input.Body.opened())
	if err != nil {
		return nil, err
	}
	if !sendsOrReceives(dependencies.Live.CastsOf(principal.UserID, principal.DeviceID), input.CastID) {
		return nil, server.castRefused(ctx, principal, "play", live.ErrNoCast, "castId", input.CastID)
	}
	if film.FileID == 0 {
		err = dependencies.Together.CastReady(input.CastID, principal.UserID)
		if err != nil {
			return nil, server.castRefused(ctx, principal, "play", live.ErrNoCast, "castId", input.CastID)
		}
	}
	startMs, err := server.castStartOf(ctx, dependencies, principal, film, input.Body.PositionMs)
	if err != nil {
		return nil, err
	}
	err = dependencies.Together.CastPuts(ctx, input.CastID, principal.UserID, film, startMs, false)
	if err != nil {
		return nil, server.castRefused(ctx, principal, "play", live.ErrNoCast, "castId", input.CastID)
	}
	played, err := dependencies.Live.Play(principal.UserID, principal.DeviceID, input.CastID)
	if err != nil {
		return nil, server.castRefused(ctx, principal, "play", err, "castId", input.CastID)
	}
	body, err := server.castBodyFor(dependencies, played, principal, castMemberships(input.CastMemberships))
	if err != nil {
		// ended as it played
		return nil, server.castRefused(ctx, principal, "play", live.ErrNoCast, "castId", input.CastID)
	}
	server.logger.InfoContext(ctx, "cast: a cast plays another film",
		slogx.EventKey, "castFilmChanged", "castId", played.ID,
		logKeyUserID, played.UserID, "by", principal.DeviceID, logKeyFileID, film.FileID)
	return &StartCastOutput{Body: body}, nil
}

// sendsOrReceives is whether casts, a device's, hold the cast castID.
func sendsOrReceives(casts []live.Cast, castID int64) bool {
	return slices.ContainsFunc(casts, func(each live.Cast) bool { return each.ID == castID })
}

// receives is whether casts, deviceID's, hold the cast castID as the one deviceID receives.
func receives(casts []live.Cast, deviceID, castID int64) bool {
	return slices.ContainsFunc(casts, func(each live.Cast) bool {
		return each.ID == castID && each.ReceiverDeviceID == deviceID
	})
}

// AcceptCastInput is the receiver's Use to a cast it was asked about.
type AcceptCastInput struct {
	AuthorizationHeader
	CastMembershipsHeader
	CastID int64 `minimum:"1" path:"id"`
}

// acceptCast notes the receiver's Use to a cast, which its sender is told on its live connection
// (D364 §2): from then on what the person plays goes to it.
func (server *Server) acceptCast(ctx context.Context, input *AcceptCastInput) (*StartCastOutput, error) {
	// A guest receiver takes its one cast as any receiver does; the registry has it accept that
	// cast alone, the only one handed to it (D465 §2).
	dependencies, principal, err := server.requireSignedInOrGuest(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	if !receives(dependencies.Live.CastsOf(principal.UserID, principal.DeviceID), principal.DeviceID, input.CastID) {
		return nil, server.castRefused(ctx, principal, "accept", live.ErrNoCast, "castId", input.CastID)
	}
	// Taken in the hub first, so the sender's pages are told it taken (D468 §1); its deadline runs
	// (D555 §3).
	dependencies.Together.CastHeard(ctx, input.CastID, principal.UserID)
	accepted, err := dependencies.Live.Accept(principal.UserID, principal.DeviceID, input.CastID)
	if err != nil {
		return nil, server.castRefused(ctx, principal, "accept", err, "castId", input.CastID)
	}
	body, err := server.castBodyFor(dependencies, accepted, principal, castMemberships(input.CastMemberships))
	if err != nil {
		return nil, server.castRefused(ctx, principal, "accept", live.ErrNoCast, "castId", input.CastID)
	}
	server.logger.InfoContext(ctx, "cast: a receiver took it",
		slogx.EventKey, "castTaken", "castId", accepted.ID, logKeyUserID,
		accepted.UserID, "by", principal.DeviceID)
	return &StartCastOutput{Body: body}, nil
}

// castNames are the names of the asking device and of the one it casts to, which must be another of
// the person's, as a person sees them, each numbered among the person's devices of its name (D875
// §11); a device not the person's is answered as a device not connected.
func (server *Server) castNames(
	ctx context.Context, dependencies *Dependencies, principal auth.Principal, toDeviceID int64,
) (senderName, receiverName string, err error) {
	if toDeviceID == principal.DeviceID {
		return "", "", server.castRefused(ctx, principal, "start", live.ErrToItself, "to", toDeviceID)
	}
	devices, err := dependencies.Auth.Devices(ctx, principal.UserID)
	if err != nil {
		return "", "", server.authError(ctx, "list devices", err)
	}
	isOwn := false
	for _, device := range devices {
		switch device.ID {
		case principal.DeviceID:
			senderName = device.ShownName()
		case toDeviceID:
			receiverName, isOwn = device.ShownName(), true
		}
	}
	if !isOwn {
		// A guest receiver is no device of theirs to list, and its grant's sender alone casts to it
		// (D465 §1); to any other it is not connected, as a device of someone else's is.
		guestName, isCastable := dependencies.Live.GuestCastableBy(principal.UserID, toDeviceID, principal.DeviceID)
		if !isCastable {
			return "", "", server.castRefused(ctx, principal, "start", live.ErrNotConnected, "to", toDeviceID)
		}
		receiverName = guestName
	}
	return senderName, receiverName, nil
}

// ListMyCastsInput asks for the casts the asking device sends or receives, sending back the
// credential and session it keeps for each, if any.
type ListMyCastsInput struct {
	AuthorizationHeader
	CastMembershipsHeader
}

// listMyCasts is the casts the asking device sends or receives, each with a credential for the
// session it is in and where it stands now, for a page loaded again to be the remote or the receiver
// once more (§6.3, D555 §4): the credential the page sends back for the cast while the cast stays in
// the session it was made for and the hub admits it, else a new one (the owner, 2026-12-03).
func (server *Server) listMyCasts(ctx context.Context, input *ListMyCastsInput) (*MyCastsOutput, error) {
	dependencies, principal, err := server.requireSignedIn(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	output := &MyCastsOutput{}
	output.Body.Casts = []CastBody{}
	kept := castMemberships(input.CastMemberships)
	for _, cast := range dependencies.Live.CastsOf(principal.UserID, principal.DeviceID) {
		body, err := server.castBodyFor(dependencies, cast, principal, kept)
		if errors.Is(err, together.ErrNoSession) {
			continue // ended as it was read
		}
		if err != nil {
			return nil, server.logInternalError(ctx, "make a cast's credential", err)
		}
		// A caster coming back is told where its cast stands (D555 §4), its remote drawn from there.
		//nolint:errcheck // a cast ended as it was read stands nowhere
		stands, isPlaying, _ := dependencies.Together.CastPosition(cast.ID, principal.UserID)
		if stands != nil {
			body.PositionMs = *stands
		}
		body.IsPlaying = isPlaying
		body.CastState = string(dependencies.Together.CastStateOf(cast.ID, principal.UserID))
		output.Body.Casts = append(output.Body.Casts, body)
	}
	return output, nil
}

// endCast ends a cast the asking device sends or receives: each of its devices is told why, and the
// answer says where it stood. A guest receiver ends its one cast as any receiver does, Stop casting
// here on its page (D469 §3); the registry has it end that cast alone, the only one it receives
// (D465 §2).
func (server *Server) endCast(ctx context.Context, input *EndCastInput) (*EndCastOutput, error) {
	dependencies, principal, err := server.requireSignedInOrGuest(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	held := dependencies.Live.CastsOf(principal.UserID, principal.DeviceID)
	if isReceiversOwnEnd(input.Body.Reason) && sendsOrReceives(held, input.CastID) &&
		!receives(held, principal.DeviceID, input.CastID) {
		return nil, invalidRequestAt(http.StatusUnprocessableEntity, "body.reason",
			"only a cast's receiver ends it "+input.Body.Reason)
	}
	// Where the film stood is its receiver's word alone: its sender's own place is its own.
	place := placeOf(input)
	if place != nil && sendsOrReceives(held, input.CastID) && !receives(held, principal.DeviceID, input.CastID) {
		return nil, invalidRequestAt(http.StatusUnprocessableEntity, "body.positionMs",
			"only a cast's receiver says where its film stood as it ended it")
	}
	cast, err := dependencies.Live.End(principal.UserID, principal.DeviceID, input.CastID, input.Body.Reason)
	if err != nil {
		return nil, server.castRefused(ctx, principal, "end", err, "castId", input.CastID)
	}
	output := &EndCastOutput{}
	positionMs, isPlaying, err := dependencies.Together.CastPosition(cast.ID, principal.UserID)
	if err == nil {
		output.Body.PositionMs, output.Body.IsPlaying = positionMs, isPlaying
		err = dependencies.Together.EndCastAt(ctx, cast.ID, principal.UserID, input.Body.Reason, place)
	}
	if err != nil && !errors.Is(err, together.ErrNoSession) {
		return nil, server.logInternalError(ctx, "end a cast", err)
	}
	server.logger.InfoContext(ctx, "cast: a cast ended",
		slogx.EventKey, "castEnded", "castId", cast.ID, logKeyUserID, cast.UserID,
		"by", principal.DeviceID, "reason", input.Body.Reason)
	return output, nil
}

// isReceiversOwnEnd is whether reason is an end of a cast its receiver alone gives, as no sender can
// know it: the core refused its receiver for its version (D675 §9), or its receiver took another
// sender's cast in its place (D804), or its receiver cast the film onward (D809).
func isReceiversOwnEnd(reason string) bool {
	return reason == together.CastReceiverRefusedForVersion || reason == together.CastReceiverTakenByAnother ||
		reason == together.CastReceiverCastOnward
}

// placeOf is where input says its cast's film stood as it ended, nil where it says not.
func placeOf(input *EndCastInput) *together.CastPlace {
	if input.Body.PositionMs == nil {
		return nil
	}
	return &together.CastPlace{PositionMs: *input.Body.PositionMs, IsPaused: input.Body.IsPaused}
}

// castBodyFor is cast as the asking device sees it, with a credential for it: the one kept names for
// it while the cast stays in the session it was made for and the hub admits it, else a new one
// (HandCast, by the cast and its person, so a pair named for a cast not the asker's is never read);
// what it plays and whether its castee took it are the hub's (D555 §2). ErrNoSession for a cast the
// hub no longer holds.
func (server *Server) castBodyFor(
	dependencies *Dependencies, cast live.Cast, principal auth.Principal, kept map[int64]together.CastHand,
) (CastBody, error) {
	hand, err := dependencies.Together.HandCast(cast.ID, principal.UserID, principal.DeviceID, kept[cast.ID])
	if err != nil {
		return CastBody{}, fmt.Errorf("make cast %d's credential: %w", cast.ID, err)
	}
	handed, err := dependencies.Together.CastHandedOf(cast.ID, principal.UserID)
	if err != nil {
		return CastBody{}, fmt.Errorf("read what cast %d hands: %w", cast.ID, err)
	}
	return castBodyOf(cast, handed, principal.DeviceID, hand), nil
}

// castBodyOf is cast as the device thisDeviceID sees it, handed as the hub has it, with its
// credential and the session it was made for.
func castBodyOf(cast live.Cast, handed together.CastHanded, thisDeviceID int64, hand together.CastHand) CastBody {
	return CastBody{
		CastID: cast.ID, IsSender: cast.SenderDeviceID == thisDeviceID, IsAccepted: handed.IsAccepted,
		FileID: handed.Film.FileID, ItemID: handed.Film.ItemID, ItemName: handed.Film.ItemName,
		DurationMs: handed.Film.DurationMs, SenderDeviceID: cast.SenderDeviceID, SenderName: cast.SenderName,
		ReceiverDeviceID: cast.ReceiverDeviceID, ReceiverName: cast.ReceiverName,
		MembershipCredential: hand.Credential, SessionID: hand.SessionID,
	}
}

// castRefused logs a cast request the registry refused, what was asked, by whom and why, at Info: a
// refusal is an answer, not a fault of the core's, but without it a Stop that did nothing cannot be
// told from one never sent (principles §28; the prod cast of 2026-11-03). It returns the answer,
// castError's.
func (server *Server) castRefused(
	ctx context.Context, principal auth.Principal, request string, err error, about ...any,
) error {
	attributes := []any{
		"request", request, logKeyUserID, principal.UserID, "by", principal.DeviceID, "why", err.Error(),
	}
	attributes = append(attributes, about...)
	server.logger.InfoContext(ctx, "cast: a request refused",
		append(attributes, slogx.EventKey, "castRequestRefused")...)
	return castError(err)
}

// castError is the answer to a cast the registry refused.
func castError(err error) error {
	switch {
	case errors.Is(err, live.ErrNotConnected), errors.Is(err, live.ErrNotInFront):
		return newError(http.StatusConflict, CodeConflict, err.Error())
	case errors.Is(err, live.ErrCastingHere):
		return newError(http.StatusConflict, CodeCastingHere, err.Error())
	case errors.Is(err, live.ErrToItself):
		return invalidRequestAt(http.StatusUnprocessableEntity, "body.toDeviceId", err.Error())
	}
	return newError(http.StatusNotFound, CodeNotFound, err.Error())
}
