// SPDX-License-Identifier: AGPL-3.0-or-later

package together

import "context"

// The hub's moves that ask outside it: a seek snapped to a keyframe (D285 §1), and a next or a
// previous finding the film it puts on (D471 §2).

// SnapSeeksBy has a long seek snapped back to the keyframe keyframeAtOrBefore finds (D285 §1).
func (hub *Hub) SnapSeeksBy(keyframeAtOrBefore KeyframeAtOrBefore) {
	hub.keyframeAtOrBefore = keyframeAtOrBefore
}

// MovesAlongBy has a next or a previous find the film it puts on by neighbour (D471 §2).
func (hub *Hub) MovesAlongBy(neighbour Neighbour) {
	hub.neighbour = neighbour
}

// NamesFilmsBy has a film put on named by namesFilm, for a guest who cannot read its title (D762).
func (hub *Hub) NamesFilmsBy(namesFilm NamesFilm) {
	hub.namesFilm = namesFilm
}

// findFilmName finds, for a film a changeItem, a next or a previous puts on, what it is called in its
// host's libraries.
func (hub *Hub) findFilmName(ctx context.Context, attachment Attachment, message *Inbound) {
	isPutOn := message.Command == CommandChangeItem || message.Command == CommandNext ||
		message.Command == CommandPrevious
	if message.Type != MessageCommand || message.FileID == 0 || !isPutOn {
		return
	}
	message.named = hub.namesFilm(ctx, hub.hostOf(attachment.SessionID),
		Played{FileID: message.FileID, ItemID: message.ItemID})
}

// findKeyframe finds, for a seek, the keyframe at or before where it asks, when the hub snaps seeks.
func (hub *Hub) findKeyframe(ctx context.Context, attachment Attachment, message *Inbound) {
	if message.Type != MessageCommand || message.Command != CommandSeek {
		return
	}
	if fileID := hub.playedOf(attachment.SessionID).FileID; fileID != 0 {
		message.keyframeMs, message.isKeyframeKnown = hub.keyframeAtOrBefore(ctx, fileID, message.PositionMs)
	}
}

// findNeighbour finds, for a next or a previous, the film after or before the session's in its
// host's ordering, as the title it plays as, one the host may play; FileID stays 0 where there is
// none, which the command refuses.
func (hub *Hub) findNeighbour(ctx context.Context, attachment Attachment, message *Inbound) {
	isNext := message.Command == CommandNext
	if message.Type != MessageCommand || (!isNext && message.Command != CommandPrevious) {
		return
	}
	message.FileID, message.ItemID = 0, 0 // a next or a previous names no film of its own
	from := hub.playedOf(attachment.SessionID)
	message.movedFrom = from.FileID
	if message.movedFrom == 0 {
		return
	}
	if neighbour, found := hub.neighbourOf(ctx, attachment.SessionID, from, isNext); found {
		message.FileID, message.ItemID = neighbour.FileID, neighbour.ItemID
	}
}

// neighbourOf is the film after from (isNext) or before it in the host of sessionID's ordering, as
// the title from plays as, one the host may play; false where there is none, or no ordering is known
// (MovesAlongBy).
func (hub *Hub) neighbourOf(ctx context.Context, sessionID int64, from Played, isNext bool) (Played, bool) {
	host := hub.hostOf(sessionID)
	neighbour, found := hub.neighbour(ctx, host, from, isNext)
	if !found || !hub.mayPlay(ctx, host, neighbour.FileID) {
		return Played{}, false
	}
	return neighbour, true
}
