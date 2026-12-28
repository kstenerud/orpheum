// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"context"
	"net/http"

	"github.com/kstenerud/orpheum/internal/core/auth"
	"github.com/kstenerud/orpheum/internal/core/library"
	"github.com/kstenerud/orpheum/internal/core/live"
	"github.com/kstenerud/orpheum/internal/core/together"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// startCast starts casting from the asking device to another of the person's, connected now, which
// is handed it on its live connection: the cast plays in the sender device's own session in Watch
// Together's hub, the receiver joined to it and the sender commanding (D88, D337, D841), playing the
// video given, if any, and every one the person plays after it until it ends (D364). Only a device on
// the asking device's network is cast to, as only one there is taken over, but for a guest receiver it
// made by its own Cast picker, which has shown it near (D875 §6). The last cast to a receiver wins:
// the one it showed ends, its sender told another device took it over (D867 §8); the one the receiver
// itself sends ends as stopped, its film replaced (D875 §10). One that casts to the asker, directly or
// through others, is not its target, casting_here; the cast the sender controlled before ends, as
// stopped (D337 §6), and with no film named moves, its film, position and pause carried to the new
// one (D875 §10). One from an own session its device no longer has, taken over as the cast was
// starting, is refused as stale (D875 §17).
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
	if server.isCastToAnotherNetwork(dependencies, principal, input.Body.ToDeviceID) {
		return nil, newError(http.StatusConflict, CodeOtherNetwork, "the device is not on this device's network")
	}
	put, err := server.castPutOf(ctx, dependencies, principal, input)
	if err != nil {
		return nil, err
	}
	opened, err := dependencies.Together.OpenCast(ctx,
		together.Person{UserID: principal.UserID, Name: principal.Name}, input.Body.TogetherCredential,
		principal.DeviceID, input.Body.ToDeviceID, input.Body.FromSessionID)
	if err != nil {
		return nil, server.togetherError(ctx, "open a cast", err)
	}
	if put.film.FileID == 0 && opened.TogetherSessionID != 0 {
		put.film = server.sessionsFilm(ctx, dependencies, principal, opened.CastID)
		if put.startMs, err = server.castStartOf(ctx, dependencies, principal, put.film,
			input.Body.PositionMs); err != nil {
			return nil, err
		}
	}
	if put.film.FileID == 0 {
		// A film an earlier cast left in the device's own session is not the caster's now: nothing
		// is on (the owner, 2026-12-28), as for a cast asked to play nothing (playInCast).
		//nolint:errcheck // just opened: one ended meanwhile is gone from the hub
		_ = dependencies.Together.CastReady(opened.CastID, principal.UserID)
	}
	//nolint:errcheck // just opened: one ended meanwhile is gone from the hub, its body empty
	_ = dependencies.Together.CastPuts(ctx, opened.CastID, principal.UserID, put.film, put.startMs, put.isPaused)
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
	server.endCastsLeft(ctx, dependencies, cast, left)
	server.logger.InfoContext(ctx, "cast: a device cast to another",
		slogx.EventKey, "castStarted", "castId", cast.ID, logKeyUserID, cast.UserID,
		"from", cast.SenderDeviceID, "to", cast.ReceiverDeviceID, logKeyFileID, put.film.FileID, "left", len(left))
	handed, _ := dependencies.Together.CastHandedOf(cast.ID, principal.UserID) //nolint:errcheck // as it began
	sent := together.CastHand{Credential: opened.SenderCredential, CastSession: opened.Receiver.CastSession}
	return &StartCastOutput{Body: castBodyOf(cast, handed, principal.DeviceID, sent)}, nil
}

// endCastsLeft ends each cast left as cast started: the sender's old one, and the receiver's own, as
// stopped; the one the receiver showed from another sender as taken over, its sender told another
// device took over (D867 §8).
func (server *Server) endCastsLeft(ctx context.Context, dependencies *Dependencies, cast live.Cast, left []live.Cast) {
	for _, each := range left {
		reason := together.CastStopped
		if each.IsTakenOver(cast) {
			reason = together.CastReceiverTakenByAnother
		}
		//nolint:errcheck // gone is ended
		_ = dependencies.Together.EndCast(ctx, each.ID, cast.UserID, reason)
	}
}

// isCastToAnotherNetwork is whether principal's device and its device toDeviceID are judged on no one
// network, as the list of local devices judges them (D875 §6): a guest receiver principal's device
// made by its Cast picker (ExpectGuest), not yet cast to, is near by the picker's word, never refused.
func (server *Server) isCastToAnotherNetwork(
	dependencies *Dependencies, principal auth.Principal, toDeviceID int64,
) bool {
	guests := dependencies.Live
	if _, isGranted := guests.GrantedGuestName(principal.UserID, toDeviceID); isGranted {
		if _, isOwnPick := guests.GuestCastableBy(principal.UserID, toDeviceID, principal.DeviceID); isOwnPick {
			return false
		}
	}
	return !server.sharingWith(dependencies, principal.UserID, principal.DeviceID)(toDeviceID)
}

// castPut is what a new cast is put to play: its film, where it starts, nil for where the person left
// it, and whether it opens paused there.
type castPut struct {
	film     together.CastFilm
	startMs  *int64
	isPaused bool
}

// castPutOf is what the cast input asks for plays: the film it names, from where it says; with none
// named, the film of the cast the asking device sends now, from where it stands and paused as it is, so
// a cast moves while casting (D875 §10); else nothing, the session's film read once the cast is opened.
func (server *Server) castPutOf(
	ctx context.Context, dependencies *Dependencies, principal auth.Principal, input *StartCastInput,
) (castPut, error) {
	if input.Body.FileID == 0 {
		if moving, isMoving := server.castMoving(dependencies, principal); isMoving {
			if !moving.isPlayedOut() {
				return moving, nil
			}
			// Where a Resume starts it: a player put at its film's very end may stand past its
			// picture's last frame, loading nothing more and never seeking there (staging, 2026-12-28).
			startMs, err := server.castStartOf(ctx, dependencies, principal, moving.film, nil)
			moving.startMs = startMs
			return moving, err
		}
	}
	film, err := server.castFilmOf(ctx, dependencies, principal, input.Body.opened())
	if err != nil {
		return castPut{}, err
	}
	startMs, err := server.castStartOf(ctx, dependencies, principal, film, input.Body.PositionMs)
	if err != nil {
		return castPut{}, err
	}
	return castPut{film: film, startMs: startMs, isPaused: input.Body.IsPaused}, nil
}

// isPlayedOut is whether put stands at its film's end, within the length a track may end before its
// film does (nodeproto.TrackEndToleranceMs): a film its receiver played to the end. A film of no
// known length is never.
func (put castPut) isPlayedOut() bool {
	return put.film.DurationMs > 0 && put.startMs != nil &&
		*put.startMs >= put.film.DurationMs-nodeproto.TrackEndToleranceMs
}

// castMoving is the film the cast principal's device sends now plays, where it stands and whether
// paused, and whether it sends one that plays a film.
func (server *Server) castMoving(dependencies *Dependencies, principal auth.Principal) (castPut, bool) {
	for _, each := range dependencies.Live.CastsOf(principal.UserID, principal.DeviceID) {
		if each.SenderDeviceID != principal.DeviceID {
			continue
		}
		handed, err := dependencies.Together.CastHandedOf(each.ID, principal.UserID)
		if err != nil || handed.Film.FileID == 0 {
			return castPut{}, false
		}
		stands, isPlaying, err := dependencies.Together.CastPosition(each.ID, principal.UserID)
		if err != nil || stands == nil {
			return castPut{film: handed.Film, startMs: handed.PositionMs, isPaused: handed.IsPaused}, true
		}
		return castPut{film: handed.Film, startMs: stands, isPaused: !isPlaying}, true
	}
	return castPut{}, false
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
