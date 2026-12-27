// SPDX-License-Identifier: AGPL-3.0-or-later

package together

import (
	"context"
	"slices"

	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// A signed-in person's part in a Watch Together session is what Mine lists of it; each page of
// theirs that is open shows it (the offer to start a session, or to move one here). Whatever changes
// it, a start, a join, a leave, a move to another device, a device gone, the session's end, is told
// once the hub's lock is let go (OnPartChanged), so the person's pages can read it again; the hub
// finds what changed by comparing each session's parts with those last told, rather than by each
// path saying so.

// part is a signed-in person's part in a session, one of their memberships there, as Mine lists it.
type part struct {
	userID   int64
	memberID int64
	isHost   bool
	// isOnADevice is whether it holds a credential of a device of the person's own (holdsOwnCredential).
	isOnADevice bool
	// devices are the person's signed-in devices it is on now (signedInDevices).
	devices []int64
}

// OnPartChanged has changed called with each signed-in person whose part in a Watch Together
// session changed: they started or joined one, left it or were taken out, it moved to another device
// of theirs or a device of theirs attached to it or went from it, or it ended. A cast's session of
// one is none. Called before the hub is used; changed is called once the hub's lock is let go, after
// any cast moved or session ended is told, so it may call the hub.
func (hub *Hub) OnPartChanged(changed func(userID int64)) {
	hub.onPartChanged = changed
}

// parts are the session's signed-in people's parts now, by member.
func (current *session) parts() map[int64]part {
	parts := map[int64]part{}
	for _, each := range current.members {
		if each.person == nil {
			continue
		}
		parts[each.id] = part{
			userID: each.person.UserID, memberID: each.id, isHost: each.isHost,
			isOnADevice: each.holdsOwnCredential(), devices: each.signedInDevices(),
		}
	}
	return parts
}

// partsGone are the people whose part ends with the session: those in it now, and those last told
// of it.
func (current *session) partsGone() []int64 {
	if !current.isParty() {
		return nil // a cast's session and a device's own have no parts (partsChanged)
	}
	var gone []int64
	for _, each := range current.parts() {
		gone = append(gone, each.userID)
	}
	for _, each := range current.toldParts {
		gone = append(gone, each.userID)
	}
	slices.Sort(gone)
	return slices.Compact(gone)
}

// partsChanged are the people, each once, whose part in a session changed since onPartChanged was
// last told: of a session ended (partsEnded), or not as last told (toldParts), which is told them
// now. A cast at home, its session not opened, is no part. The caller holds the mutex.
func (hub *Hub) partsChanged() []int64 {
	changed := hub.partsEnded
	hub.partsEnded = nil
	for _, each := range hub.sessions {
		if !each.isParty() {
			continue
		}
		now := each.parts()
		changed = append(changed, each.partsNotTold(now)...)
		each.toldParts = now
	}
	slices.Sort(changed)
	return slices.Compact(changed)
}

// partsNotTold are the people whose part in the session, now, is not as onPartChanged was last told
// it (toldParts).
func (current *session) partsNotTold(now map[int64]part) []int64 {
	var changed []int64
	for memberID, was := range current.toldParts {
		if is, found := now[memberID]; !found || !samePart(was, is) {
			changed = append(changed, was.userID)
		}
	}
	for memberID, is := range now {
		if _, found := current.toldParts[memberID]; !found {
			changed = append(changed, is.userID)
		}
	}
	return changed
}

// samePart is whether two parts are the same, as Mine lists them.
func samePart(was, is part) bool {
	return was.memberID == is.memberID && was.isHost == is.isHost && was.isOnADevice == is.isOnADevice &&
		slices.Equal(was.devices, is.devices)
}

// unlockTelling lets the mutex go, then publishes to castEnded each cast ended while it was held
// (endCast), by ctx, the context of the call that ended it (D621 step 2), and tells onCastMoved each
// cast moved, then its devices left behind (tellMovedDevices), and onPartChanged each person whose
// part in a session changed, as one ended with its session (endSession) or otherwise (partsChanged),
// then onPlayingChanged each person for whom what a device of theirs plays changed (playingChanged),
// so a listener may call the hub. It is one of the two
// places the mutex is let go, with unlockNothingToTell, which a method without a ctx uses
// (TestArch_TheHubsMutexIsLetGoInOnePlace): every method that takes the lock and has a ctx lets it
// go here, so none can end a cast or a session, or change a person's part, and leave it untold.
func (hub *Hub) unlockTelling(ctx context.Context) {
	castsEnded, moved := hub.castsEndedToTell, hub.movedToTell
	changed := hub.partsChanged()
	playing := hub.playingChanged()
	hub.castsEndedToTell, hub.movedToTell = nil, nil
	hub.mutex.Unlock()
	for _, each := range castsEnded {
		hub.castEnded.Publish(ctx, each)
	}
	for _, each := range moved {
		hub.onCastMoved(ctx, each)
		hub.tellMovedDevices(each)
	}
	for _, userID := range changed {
		hub.onPartChanged(userID)
	}
	for _, userID := range playing {
		hub.onPlayingChanged(userID)
	}
}

// unlockNothingToTell lets the mutex go for a method that has no ctx to tell by, so may end no cast
// or session, move no cast and change no person's part: a reading, or a change to a cast's or a
// link's own state. Where it finds one all the same, it logs it (togetherUntold) and leaves it to be
// told as the next unlockTelling lets the lock go, as before; the package's tests fail on that line.
// What a person's devices play, which a cast's own state changes too, needs no ctx, and is told here
// as there (playingChanged). The caller holds the mutex.
func (hub *Hub) unlockNothingToTell() {
	untold := hub.untold()
	playing := hub.playingChanged()
	hub.mutex.Unlock()
	if untold != "" {
		hub.logger.Error("watch together: a method without a context to tell by left something to tell",
			slogx.EventKey, "togetherUntold", "untold", untold)
	}
	for _, userID := range playing {
		hub.onPlayingChanged(userID)
	}
}

// untold names what is waiting to be told as the lock is let go, else "". The caller holds the
// mutex.
func (hub *Hub) untold() string {
	switch {
	case len(hub.castsEndedToTell) > 0:
		return "castEnded"
	case len(hub.movedToTell) > 0:
		return "castMoved"
	case len(hub.partsEnded) > 0:
		return "partEnded"
	}
	for _, each := range hub.sessions {
		if each.isParty() && len(each.partsNotTold(each.parts())) > 0 {
			return "partChanged"
		}
	}
	return ""
}
