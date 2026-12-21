// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"context"
	"errors"
	"net/http"

	"github.com/kstenerud/orpheum/internal/core/discovery"
	"github.com/kstenerud/orpheum/internal/core/textindex"
	"github.com/kstenerud/orpheum/internal/core/together"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// Joining a Watch Together session by its link, and asking first whether the link would admit its
// holder (D243 §3, D246 §3, D778).

// JoinTogetherInput joins a session by a link's secret, read from after # (D243 §3), with the name
// the others will see (D246 §3).
type JoinTogetherInput struct {
	// AuthorizationHeader is optional: someone signed in joins as themselves, and their session
	// follows them to their other devices (D267 §2).
	AuthorizationHeader
	Body struct {
		Secret string `json:"secret" maxLength:"100" minLength:"1"`
		Name   string `doc:"How the others see you" json:"name" maxLength:"100" minLength:"1"`
		// HeldCredential and ShouldLeaveOther are a person's other session (D372 §8): one this
		// browser keeps a membership of, by link alone, and their yes to leaving it, or the one they
		// are in signed in, to join this one.
		HeldCredential   string `doc:"A membership this browser keeps, of another session" json:"heldCredential,omitempty" maxLength:"100" required:"false"`                            //nolint:lll // one struct tag
		ShouldLeaveOther bool   `doc:"Leave the other session you are in, which a join is refused for otherwise (inAnotherSession)" json:"shouldLeaveOther,omitempty" required:"false"` //nolint:lll // one struct tag
	}
	ClientFacts
}

// CheckTogetherLinkInput asks whether a link's secret would admit its holder now, before its join's
// form is shown (VQ172(3)). In a body, as the join's is, so the secret is in no address or log.
type CheckTogetherLinkInput struct {
	Body struct {
		Secret string `json:"secret" maxLength:"100" minLength:"1"`
	}
	ClientFacts
}

// CheckTogetherLinkOutput is what the join's page needs of the server beyond its link's admitting:
// where Decline sends its guest.
type CheckTogetherLinkOutput struct {
	Body struct {
		Website string `doc:"The project's site, where a guest who declines is sent; absent where this build suggests none" json:"website,omitempty"` //nolint:lll // one struct tag
	}
}

// JoinTogetherOutput is the membership: its credential, which every device of the person says hello
// with, and which their player plays by.
type JoinTogetherOutput struct {
	Body struct {
		SessionID            int64  `json:"sessionId"`
		MemberID             int64  `json:"memberId"`
		MembershipCredential string `json:"membershipCredential"`
		Locator              string `doc:"What this device finds the server by through a discovery" json:"locator"`
		Website              string `doc:"The project's site, where a guest by link is sent once their session ends; absent where this build suggests none" json:"website,omitempty"` //nolint:lll // one struct tag
	}
}

func (server *Server) joinTogether(ctx context.Context, input *JoinTogetherInput) (*JoinTogetherOutput, error) {
	dependencies, err := server.readyDependencies()
	if err != nil {
		return nil, err
	}
	name := textindex.Line(input.Body.Name)
	if name == "" {
		return nil, invalidRequestAt(http.StatusUnprocessableEntity, "body.name", "a name is needed")
	}
	signedIn, _, err := signedInBy(ctx, dependencies, bearerToken(input.Authorization), false)
	if err != nil {
		return nil, server.authError(ctx, "check the sign-in of someone joining by a link", err)
	}
	var person *together.Person
	if signedIn != nil {
		person = &signedIn.Person
	}
	if waits := linkWaits(dependencies, input.clientAddress); waits != nil {
		return nil, waits
	}
	joined, err := dependencies.Together.Join(ctx, input.Body.Secret, name, person, together.Leaving{
		HeldCredential: input.Body.HeldCredential, ShouldLeave: input.Body.ShouldLeaveOther,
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
			append([]any{slogx.EventKey, "togetherJoinRefused", "err", err}, signedInAttributes(signedIn)...)...)
		server.logger.DebugContext(ctx, "watch together: the refused join's name",
			slogx.EventKey, "togetherJoinRefusedName", "name", name)
		return nil, server.togetherError(ctx, "join a session", err)
	}
	server.logger.InfoContext(ctx, "watch together: someone joined by a link", append([]any{
		slogx.EventKey, "togetherJoined",
		logKeySessionID, joined.SessionID, logKeyMemberID, joined.MemberID, "isSignedIn", person != nil,
	}, signedInAttributes(signedIn)...)...)
	server.logger.DebugContext(ctx, "watch together: the joined member's name", slogx.EventKey, "togetherJoinedName",
		logKeySessionID, joined.SessionID, logKeyMemberID, joined.MemberID, "name", name)
	if person != nil { // a guest's cast goes into the session they join (D555 §7)
		server.castsFollowIn(ctx, dependencies, bearerToken(input.Authorization), joined)
		server.castsTakePart(ctx, dependencies, person.UserID, joined.SessionID)
	}
	output := &JoinTogetherOutput{}
	output.Body.SessionID, output.Body.MemberID = joined.SessionID, joined.MemberID
	output.Body.MembershipCredential, output.Body.Locator = joined.MembershipCredential, joined.Locator
	// Kept with the membership, so the session's end goes there without asking the server (D781).
	output.Body.Website = discovery.Suggested().Website
	return output, nil
}

// checkTogetherLink answers whether a link would admit its holder now, 200 with the website a guest
// who declines is sent to, or refuses it as the join would, 404 notFound, a secret no link has alone
// making its address wait (D780 §1): a guest opening a link used already in another browser was shown
// the join's form, and told only once they had filled it in (the owner, 2026-10-30, VQ172(3)). It
// tells the link's holder no more than the join's refusal does, and anyone without the link nothing.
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
	if standing := dependencies.Together.StandingOfLink(input.Body.Secret); standing != together.LinkAdmitting {
		server.logTogetherRefusal(ctx, dependencies, "check", standing == together.LinkUnknown, nil)
		// Only a secret no link of the core's has is a wrong one, whose address waits and is counted;
		// a link used, withdrawn or expired is refused alike, as its holder may well open it again
		// (D780 §1).
		if standing == together.LinkUnknown {
			return nil, linkSecretRefused(dependencies, input.clientAddress)
		}
		return nil, wrongLink()
	}
	output := &CheckTogetherLinkOutput{}
	output.Body.Website = discovery.Suggested().Website
	return output, nil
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
