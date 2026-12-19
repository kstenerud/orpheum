// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"context"

	"github.com/kstenerud/orpheum/internal/core/together"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// TogetherRightsInput sets what a guest may do to playback: the host's Can control switch gives or
// takes them all at once, and they stay separate here (R24, D752 §7).
type TogetherRightsInput struct {
	AuthorizationHeader
	SessionID int64 `minimum:"1" path:"id"`
	MemberID  int64 `minimum:"1" path:"member"`
	Body      TogetherRightsBody
}

func (server *Server) giveTogetherRights(ctx context.Context, input *TogetherRightsInput) (*struct{}, error) {
	dependencies, principal, err := server.requireSignedIn(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	rights := together.Rights(input.Body)
	err = dependencies.Together.GiveRights(ctx, input.SessionID, principal.UserID, input.MemberID, rights)
	if err != nil {
		return nil, server.togetherError(ctx, "give a guest rights", err)
	}
	server.logger.InfoContext(ctx, "watch together: the host set what a guest may do to playback",
		slogx.EventKey, "togetherRightsGiven", "sessionId", input.SessionID, "memberId", input.MemberID,
		"mayPlayPause", rights.CanPlayPause, "maySeek", rights.CanSeek, "mayNext", rights.CanNext)
	return &struct{}{}, nil
}
