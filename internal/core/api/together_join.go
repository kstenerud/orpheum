// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"context"
	"errors"

	"github.com/kstenerud/orpheum/internal/core/auth"
	"github.com/kstenerud/orpheum/internal/core/textindex"
	"github.com/kstenerud/orpheum/internal/core/together"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// Joining a Watch Together session by its link, and asking first whether the link would admit its
// holder (D243 §3, D246 §3, D778).

// JoinTogetherInput joins a session by a link's secret, read from after # (D243 §3), with the name
// the others will see (D246 §3), which only a new place needs: a place moved here keeps its own
// (D867 §12).
type JoinTogetherInput struct {
	// AuthorizationHeader is optional: someone signed in joins as themselves, and their session
	// follows them to their other devices (D267 §2).
	AuthorizationHeader
	Body struct {
		Secret string `json:"secret" maxLength:"100" minLength:"1"`
		Name   string `doc:"How the others see you; a place moved here keeps its own" json:"name,omitempty" maxLength:"100" required:"false"` //nolint:lll // one struct tag
		// HeldCredential and ShouldLeaveOther are a person's other session (D372 §8): one this
		// browser keeps a membership of, by link alone, and their yes to leaving it, or the one they
		// are in signed in, to join this one.
		HeldCredential   string `doc:"A membership this browser keeps, of another session" json:"heldCredential,omitempty" maxLength:"100" required:"false"`                            //nolint:lll // one struct tag
		ShouldLeaveOther bool   `doc:"Leave the other session you are in, which a join is refused for otherwise (inAnotherSession)" json:"shouldLeaveOther,omitempty" required:"false"` //nolint:lll // one struct tag
		// ShouldMoveHere is the holder's yes to moving the link's place here from the device it is
		// on, which the join is refused for otherwise (D867 §5).
		ShouldMoveHere bool `doc:"Move the link's place here from the device it is on, which a join is refused for otherwise (placeElsewhere)" json:"shouldMoveHere,omitempty" required:"false"` //nolint:lll // one struct tag
	}
	ClientFacts
}

// CheckTogetherLinkInput asks whether a link's secret would admit its holder now, and whether its place
// is on another device already, before its join's form is shown (VQ172(3), D867 §5). In a body, as the
// join's is, so the secret is in no address or log.
type CheckTogetherLinkInput struct {
	// AuthorizationHeader is optional: the session's own host, signed in, is refused their own link
	// before any form (D867 §12).
	AuthorizationHeader
	Body struct {
		Secret string `json:"secret" maxLength:"100" minLength:"1"`
	}
	ClientFacts
}

// CheckTogetherLinkOutput is a link that would admit its holder now: whether to a new place, which
// asks their name, or by moving its place here from the device it is on, which asks whether to
// (D867 §5).
type CheckTogetherLinkOutput struct {
	Body struct {
		IsPlaceElsewhere bool `doc:"Whether the link's place is on another device already: a join moves it here (D867 §5)" json:"isPlaceElsewhere"` //nolint:lll // one struct tag
	}
}

// JoinTogetherOutput is the membership: its credential, which every device of the person says hello
// with, and which their player plays by.
type JoinTogetherOutput struct {
	Body struct {
		SessionID            int64          `json:"sessionId"`
		MemberID             int64          `json:"memberId"`
		MembershipCredential string         `json:"membershipCredential"`
		Locator              string         `doc:"What this device finds the server by through a discovery; empty where the device keeps the one it has, its place taken back by the credential it held it by (D871 §3)" json:"locator"`                     //nolint:lll // one struct tag
		CastAgain            *CastAgainBody `doc:"Where the place moved here, the cast its device it moved from said its browser made, which the move ended: this device is offered to make it again (D871 §8)" json:"castAgain,omitempty" required:"false"` //nolint:lll // one struct tag
	}
}

// CastAgainBody is a cast a move ended on the device it moved from, made by that device's browser,
// which the device moved to is offered to make again, by its own browser's picker (D871 §8).
type CastAgainBody struct {
	Kind         string `enum:"googleCast,airPlay" json:"kind"`
	ReceiverName string `doc:"The Google Cast device's name; none for AirPlay, whose receiver a page never learns" json:"receiverName,omitempty" required:"false"` //nolint:lll // one struct tag
}

// castAgainBody is said, the cast a move's devices cut off said they made, as a move's answer says it;
// nil for none.
func castAgainBody(said *together.Casting) *CastAgainBody {
	if said == nil {
		return nil
	}
	return &CastAgainBody{Kind: string(said.Kind), ReceiverName: said.ReceiverName}
}

// followingSignedIn is the casts of the account signedIn is that may follow a place its link moves to
// signedIn's device (D867 §7); none for one not signed in.
func (server *Server) followingSignedIn(dependencies *Dependencies, signedIn *together.SignedIn) []int64 {
	if signedIn == nil {
		return nil
	}
	return server.followingTo(dependencies, signedIn.UserID, signedIn.DeviceID)
}

// followingTo is the casts of userID's that may follow a seat of theirs moved to toDevice (D867 §7):
// each whose receiver is on one network with toDevice, as the core judges it from every network it
// saw the two on lately and those of the person's other devices between them (D874 §2). A device it
// has not seen since it started, or that named no network, is on none, so its cast stays where it is.
func (server *Server) followingTo(dependencies *Dependencies, userID, toDevice int64) []int64 {
	return dependencies.Live.FollowingCastsOf(userID, toDevice,
		server.deviceNetworks.sharingWith(userID, toDevice, dependencies.Clock.Now()))
}

// followingKept is the casts of principal's that may follow a session they take over to their device
// (followingTo), as castKept chooses where both devices cast (D874 §7): "mine", none, so the one taken
// over ends and the asking device's comes along into the session; "theirs", each that may, the
// asking device's own casts ended first, as stopped, so its receiver stops; none, each that may.
func (server *Server) followingKept(
	ctx context.Context, dependencies *Dependencies, principal auth.Principal, castKept string,
) []int64 {
	if castKept == "mine" {
		return nil
	}
	if castKept == "theirs" {
		for _, each := range dependencies.Live.CastsOf(principal.UserID, principal.DeviceID) {
			if each.SenderDeviceID != principal.DeviceID {
				continue
			}
			if _, err := dependencies.Live.End(principal.UserID, principal.DeviceID, each.ID,
				together.CastStopped); err != nil {
				continue // ended meanwhile
			}
			//nolint:errcheck // one ended meanwhile is gone from the hub
			_ = dependencies.Together.EndCast(ctx, each.ID, principal.UserID, together.CastStopped)
			server.logger.InfoContext(ctx, "cast: a cast ended",
				slogx.EventKey, "castEnded", "castId", each.ID, logKeyUserID, principal.UserID,
				"by", principal.DeviceID, "reason", together.CastStopped)
		}
	}
	return server.followingTo(dependencies, principal.UserID, principal.DeviceID)
}

func (server *Server) joinTogether(ctx context.Context, input *JoinTogetherInput) (*JoinTogetherOutput, error) {
	dependencies, err := server.readyDependencies()
	if err != nil {
		return nil, err
	}
	name := textindex.Line(input.Body.Name)
	signedIn, _, err := signedInBy(ctx, dependencies, bearerToken(input.Authorization), false)
	if err != nil {
		return nil, server.authError(ctx, "check the sign-in of someone joining by a link", err)
	}
	person := personOf(signedIn)
	if waits := linkWaits(dependencies, input.clientAddress); waits != nil {
		return nil, waits
	}
	joined, err := dependencies.Together.Join(ctx, input.Body.Secret, name, signedIn, together.Leaving{
		HeldCredential: input.Body.HeldCredential, ShouldLeave: input.Body.ShouldLeaveOther,
		ShouldMoveHere: input.Body.ShouldMoveHere, Following: server.followingSignedIn(dependencies, signedIn),
	})
	if errors.Is(err, together.ErrNoSession) {
		isWrongSecret := !errors.Is(err, together.ErrLinkSpent)
		server.logTogetherRefusal(ctx, dependencies, "join", isWrongSecret, err)
		if !isWrongSecret { // one the core holds: no wrong secret (D780 §1)
			return nil, wrongLink()
		}
		return nil, linkSecretRefused(dependencies, input.clientAddress)
	}
	if err != nil {
		server.logger.InfoContext(ctx, "watch together: a join was refused",
			append([]any{slogx.EventKey, "togetherJoinRefused"}, refusalAttributes(err, signedIn)...)...)
		server.logger.DebugContext(ctx, "watch together: the refused join's name",
			slogx.EventKey, "togetherJoinRefusedName", "name", name)
		return nil, server.togetherError(ctx, "join a session", err)
	}
	server.logger.InfoContext(ctx, "watch together: someone joined by a link", append([]any{
		slogx.EventKey, "togetherJoined",
		logKeySessionID, joined.SessionID, logKeyMemberID, joined.MemberID, "isSignedIn", person != nil,
	}, signedInAttributes(signedIn)...)...)
	server.logCastsOfSeatMoved(ctx, joined.CastsEnded)
	server.logger.DebugContext(ctx, "watch together: the joined member's name", slogx.EventKey, "togetherJoinedName",
		logKeySessionID, joined.SessionID, logKeyMemberID, joined.MemberID, "name", name)
	if person != nil { // a guest's cast goes into the session they join (D555 §7)
		server.castsFollow(ctx, dependencies, sentFrom{userID: person.UserID, deviceID: signedIn.DeviceID},
			joined.SessionID, joined.CastsFollowed)
		server.castsFollowIn(ctx, dependencies, bearerToken(input.Authorization), joined)
		server.castsTakePart(ctx, dependencies, person.UserID, joined.SessionID)
	}
	output := &JoinTogetherOutput{}
	output.Body.SessionID, output.Body.MemberID = joined.SessionID, joined.MemberID
	output.Body.MembershipCredential, output.Body.Locator = joined.MembershipCredential, joined.Locator
	output.Body.CastAgain = castAgainBody(joined.CastAgain)
	return output, nil
}

// checkTogetherLink answers whether a link would admit its holder now, and whether by moving its place
// here (D867 §5), or refuses it as the join would, 404 notFound, a secret no link has alone making its
// address wait (D780 §1): a guest opening a link used already in another browser was shown the join's
// form, and told only once they had filled it in (the owner, 2026-10-30, VQ172(3)). The session's own
// host, signed in, is refused their own link, 409 ownSession, as the join refuses it (D867 §12). It
// tells the link's holder no more than the join's refusal does, and anyone without the link nothing; and
// it names no site (D807 §2).
func (server *Server) checkTogetherLink(
	ctx context.Context, input *CheckTogetherLinkInput,
) (*CheckTogetherLinkOutput, error) {
	dependencies, err := server.readyDependencies()
	if err != nil {
		return nil, err
	}
	if waits := linkWaits(dependencies, input.clientAddress); waits != nil {
		return nil, waits
	}
	signedIn, _, err := signedInBy(ctx, dependencies, bearerToken(input.Authorization), false)
	if err != nil {
		return nil, server.authError(ctx, "check the sign-in of someone checking a link", err)
	}
	output := &CheckTogetherLinkOutput{}
	switch standing := dependencies.Together.StandingOfLink(input.Body.Secret, personOf(signedIn)); standing {
	case together.LinkAdmitting:
	case together.LinkMovesPlace:
		output.Body.IsPlaceElsewhere = true
	case together.LinkOwnSession:
		return nil, server.togetherError(ctx, "check a link", together.ErrOwnSession)
	case together.LinkUnknown:
		// Only a secret no link of the core's has is a wrong one, whose address waits and is counted
		// (D780 §1).
		server.logTogetherRefusal(ctx, dependencies, "check", true, nil)
		return nil, linkSecretRefused(dependencies, input.clientAddress)
	case together.LinkSpent:
		// A link withdrawn, or whose place has gone, is refused as a wrong one is, but its address does
		// not wait, as its holder may well open it again (D780 §1).
		server.logTogetherRefusal(ctx, dependencies, "check", false, nil)
		return nil, wrongLink()
	}
	return output, nil
}

// personOf is the person signedIn is signed in as, or nil for nobody.
func personOf(signedIn *together.SignedIn) *together.Person {
	if signedIn == nil {
		return nil
	}
	return &signedIn.Person
}

// logTogetherRefusal says a Watch Together link refused, by a check or a join (way), at debug and one
// line a minute at most across the process, whatever address it came from (D780 §3): a refusal is no
// fault of the core's, and a flood of them would flood the log, but a problem that leads to refusals
// must still be one a person can follow. The line says how many refusals it stands for since the one
// before it, and of this one its way, whether its secret was a wrong one, and the join's error.
func (server *Server) logTogetherRefusal(
	ctx context.Context, dependencies *Dependencies, way string, isWrongSecret bool, err error,
) {
	isSaid, count := server.togetherRefusals.Recur(dependencies.Clock.Now())
	if !isSaid {
		return
	}
	attributes := []any{
		slogx.EventKey, "togetherLinkRefused", "refusalCount", count, "way", way, "isWrongSecret", isWrongSecret,
	}
	if err != nil {
		attributes = append(attributes, "err", err)
	}
	server.logger.DebugContext(ctx, "watch together: links were refused", attributes...)
}
