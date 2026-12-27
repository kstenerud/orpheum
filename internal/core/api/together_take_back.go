// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"context"

	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// TakeTogetherBackInput takes a guest's place back to the device it moved away from, by the
// membership credential that device held, which the move cut off (D870). In a body, so the credential
// is in no address or log.
type TakeTogetherBackInput struct {
	// AuthorizationHeader is optional: someone signed in takes the place back as themselves, as a
	// link's move makes it the account of whoever opened it last (D867 §13).
	AuthorizationHeader
	Body struct {
		MembershipCredential string `doc:"The membership this device held as the place moved away" json:"membershipCredential" maxLength:"100" minLength:"1"` //nolint:lll // one struct tag
	}
	ClientFacts
}

// takeTogetherBack moves a guest's place back to the device it moved away from, whose page offers it
// back (D870): 404 notFound where no place moved away from it, or its session is over; 409 as a join
// is refused where the person is in another session (D372 §8).
func (server *Server) takeTogetherBack(ctx context.Context, input *TakeTogetherBackInput) (*JoinTogetherOutput, error) {
	dependencies, err := server.readyDependencies()
	if err != nil {
		return nil, err
	}
	signedIn, _, err := signedInBy(ctx, dependencies, bearerToken(input.Authorization), false)
	if err != nil {
		return nil, server.authError(ctx, "check the sign-in of someone taking a place back", err)
	}
	taken, err := dependencies.Together.TakeBack(ctx, input.Body.MembershipCredential, signedIn,
		server.followingSignedIn(dependencies, signedIn))
	if err != nil {
		server.logger.InfoContext(ctx, "watch together: a take back was refused",
			append([]any{slogx.EventKey, "togetherTakeBackRefused"}, refusalAttributes(err, signedIn)...)...)
		return nil, server.togetherError(ctx, "take a place back", err)
	}
	server.logger.InfoContext(ctx, "watch together: a place was taken back", append([]any{
		slogx.EventKey, "togetherTakenBack",
		logKeySessionID, taken.SessionID, logKeyMemberID, taken.MemberID, "isSignedIn", signedIn != nil,
	}, signedInAttributes(signedIn)...)...)
	server.logCastsOfSeatMoved(ctx, taken.CastsEnded)
	if person := personOf(signedIn); person != nil { // as a join's casts go (D555 §7)
		server.castsFollow(ctx, dependencies, sentFrom{userID: person.UserID, deviceID: signedIn.DeviceID},
			taken.SessionID, taken.CastsFollowed)
		server.castsFollowIn(ctx, dependencies, bearerToken(input.Authorization), taken)
		server.castsTakePart(ctx, dependencies, person.UserID, taken.SessionID)
	}
	output := &JoinTogetherOutput{}
	output.Body.SessionID, output.Body.MemberID = taken.SessionID, taken.MemberID
	output.Body.MembershipCredential, output.Body.Locator = taken.MembershipCredential, taken.Locator
	output.Body.CastAgain = castAgainBody(taken.CastAgain)
	return output, nil
}
