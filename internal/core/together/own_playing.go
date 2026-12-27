// SPDX-License-Identifier: AGPL-3.0-or-later

package together

import (
	"maps"
	"slices"
	"time"
)

// Each of a person's devices with a film open plays it in its own session (D771 §1), Watch Together
// or not: the pill's sheet lists them, and any other of the person's devices may take one over
// (D872 §1, §3). Whatever changes what one plays, a film put on or closed, played or paused, a device
// come or gone, a cast sent from it, the session's end or its move to another device, is told once
// the hub's lock is let go (OnPlayingChanged), so the person's pages can read it again; as with a
// part (parts_told.go), the hub finds what changed by comparing with what it last told.

// DevicePlaying is what one of a person's devices plays in its own session (D872 §1).
type DevicePlaying struct {
	DeviceID, SessionID int64
	// FileID and ItemID are the film open, as the title it plays as; Named, what it is called.
	FileID, ItemID int64
	Named          FilmName
	// Position is where it stands now, and IsPlaying whether it plays or is paused.
	Position  time.Duration
	IsPlaying bool
	// Casting is the cast the device's browser says it makes, Google Cast or AirPlay (D871 §8); nil
	// for none. A cast to an Orpheum receiver is the live registry's to say.
	Casting *Casting
}

// devicePlays is what OnPlayingChanged compares of a device's DevicePlaying: all but where it
// stands, which moves on by itself while it plays.
type devicePlays struct {
	deviceID, sessionID, fileID, itemID int64
	isPlaying                           bool
	casting                             Casting
	casts                               int
}

// OnPlayingChanged has changed called with each signed-in person for whom what a device of theirs
// plays changed (Playing), once the hub's lock is let go. Called before the hub is used.
func (hub *Hub) OnPlayingChanged(changed func(userID int64)) {
	hub.onPlayingChanged = changed
}

// Playing is what each of userID's devices with a film open plays, by device (D872 §1): a device whose
// own session has a film put on, and which says hello in it or sends a cast from it.
func (hub *Hub) Playing(userID int64) []DevicePlaying {
	hub.mutex.Lock()
	defer hub.unlockNothingToTell()
	now := hub.clock.Now()
	var playing []DevicePlaying
	for _, each := range hub.ownPlaying() {
		if each.hostUserID != userID {
			continue
		}
		entry := DevicePlaying{
			DeviceID: each.ownDevice, SessionID: each.id, FileID: each.group.fileID, ItemID: each.group.itemID,
			Named: each.group.named, Position: each.positionAt(now), IsPlaying: each.isPlayingOn(),
		}
		if said := each.castingOfOwnDevice(); said != nil {
			copied := *said
			entry.Casting = &copied
		}
		playing = append(playing, entry)
	}
	slices.SortFunc(playing, func(a, b DevicePlaying) int { return int(a.DeviceID - b.DeviceID) })
	return playing
}

// ownPlaying is every device's own session with a film open on it (Playing). The caller holds the
// mutex.
func (hub *Hub) ownPlaying() []*session {
	var open []*session
	for _, each := range hub.sessions {
		if each.ownDevice == 0 || hub.own[each.ownDevice] != each.id || each.group.fileID == 0 {
			continue
		}
		if each.isOwnDeviceAttached() || hub.castsFromOwnDevice(each) > 0 {
			open = append(open, each)
		}
	}
	return open
}

// isPlayingOn is whether the session's film plays, or waits to, rather than being paused.
func (current *session) isPlayingOn() bool {
	return current.group.state == GroupPlaying || current.group.state == GroupWaiting
}

// ownDeviceAttached is the host's attachment by the session's own device, nil for none.
func (current *session) ownDeviceAttached() *device {
	host := current.hostMember()
	if host == nil {
		return nil
	}
	for _, id := range slices.Sorted(maps.Keys(host.devices)) {
		if on := host.devices[id]; on.signedInDevice == current.ownDevice {
			return on
		}
	}
	return nil
}

// isOwnDeviceAttached is whether the session's own device says hello in it.
func (current *session) isOwnDeviceAttached() bool {
	return current.ownDeviceAttached() != nil
}

// castingOfOwnDevice is the cast the session's own device says its browser makes, nil for none.
func (current *session) castingOfOwnDevice() *Casting {
	if on := current.ownDeviceAttached(); on != nil {
		return on.casting
	}
	return nil
}

// castsFromOwnDevice is how many casts are sent from the session's own device in it. The caller holds
// the mutex.
func (hub *Hub) castsFromOwnDevice(own *session) int {
	count := 0
	for _, each := range hub.casts {
		if each.sessionID == own.id && each.senderDevice == own.ownDevice {
			count++
		}
	}
	return count
}

// playingNow is, by person, what OnPlayingChanged compares of what their devices play now. The caller
// holds the mutex.
func (hub *Hub) playingNow() map[int64][]devicePlays {
	now := map[int64][]devicePlays{}
	for _, each := range hub.ownPlaying() {
		plays := devicePlays{
			deviceID: each.ownDevice, sessionID: each.id, fileID: each.group.fileID, itemID: each.group.itemID,
			isPlaying: each.isPlayingOn(), casts: hub.castsFromOwnDevice(each),
		}
		if said := each.castingOfOwnDevice(); said != nil {
			plays.casting = *said
		}
		now[each.hostUserID] = append(now[each.hostUserID], plays)
	}
	for _, plays := range now {
		slices.SortFunc(plays, func(a, b devicePlays) int { return int(a.deviceID - b.deviceID) })
	}
	return now
}

// playingChanged are the people, each once, for whom what their devices play is not as
// onPlayingChanged was last told it, which is told them now. The caller holds the mutex.
func (hub *Hub) playingChanged() []int64 {
	now := hub.playingNow()
	changed := hub.playingNotTold(now)
	hub.toldPlaying = now
	return changed
}

// playingNotTold are the people for whom now is not as onPlayingChanged was last told it, in order.
// The caller holds the mutex.
func (hub *Hub) playingNotTold(now map[int64][]devicePlays) []int64 {
	var changed []int64
	for userID, plays := range now {
		if !slices.Equal(hub.toldPlaying[userID], plays) {
			changed = append(changed, userID)
		}
	}
	for userID := range hub.toldPlaying {
		if _, found := now[userID]; !found {
			changed = append(changed, userID)
		}
	}
	slices.Sort(changed)
	return changed
}
