// SPDX-License-Identifier: AGPL-3.0-or-later

package together

// A host's device that takes over another device's film puts it on in the Watch Together session it
// hosts, as a change of film: its guests stay and see the film taken over, and no session is left
// behind (D875 §6, amending D867 §7, under which the asking device's own session was left to its idle
// end with its guests in it). The device taken from may take the film back alone, its guests staying
// with the host, while the session still has that film on as it was put on.

// filmTaken is a film a host's device took over into the session it hosts: the device it was taken
// from, the film, and the seq of the change that put it on, so that once anything else is put on,
// the same film again included, it is no longer the film taken (filmTakenBackBy).
type filmTaken struct {
	fromDevice, fileID, putOnSeq int64
}

// hostingOn is the Watch Together session the device that asks hosts, into which a take over of taken
// puts its film; nil where the device hosts none, or taken is that session, or itself has guests,
// whose session moves to the device whole as before (D872 §6). The caller holds the mutex.
func (hub *Hub) hostingOn(taken *session, ask HereAsk) *session {
	into, found := hub.sessions[hub.own[ask.DeviceID]]
	if !found || into == taken || !into.isOpen || into.ownDevice != ask.DeviceID || taken.isParty() ||
		into.hostUserID != ask.UserID {
		return nil
	}
	return into
}

// filmIntoHosting moves the film of from, another device's own session, into into, the session the
// asking device hosts, from where it stood and as it stood, paused or playing. A cast of from's that
// follows the move (Take over cast) takes the host's part in into, told it moved (CastMoved) and handed
// into's film, which is its own, so it plays on; every other ends, movedAway, as at any take over. The
// device taken from is told the film moved to the asking device, and from ends, no session left
// behind. It returns the asking device's credential for into. The caller holds the mutex.
func (hub *Hub) filmIntoHosting(
	from *session, fromHost *member, into *session, made madeCredential, ask HereAsk,
) HostedHere {
	now := hub.clock.Now()
	position, isPaused := from.positionAt(now), !from.isPlayingOn()
	film := Played{FileID: from.group.fileID, ItemID: from.group.itemID, named: from.group.named}
	host := into.hostMember()
	into.setFilm(now, film, position)
	into.filmPutOn(now, isPaused, host.id)
	into.taken = filmTaken{fromDevice: from.ownDevice, fileID: film.FileID, putOnSeq: into.group.putOnSeq}
	// from ends in this step, so the credential its part is bound by admits nothing
	dest := ask.move()
	dest.intoSessionID = into.id // the device taken from finds the film there, for Take back
	moved := hub.partHere(from, fromHost, madeCredential{}, dest)
	for _, id := range moved.followed {
		hub.castIntoSession(hub.casts[id], from, fromHost, into, host)
	}
	hub.endSession(from, "movedAway")
	made.isFromOpening = false // the session is the asking device's own
	host.addCredential(made)
	into.touch(now)
	return HostedHere{
		SessionID: into.id, Credential: made.credential, Ended: moved.ended, CastsFollowed: moved.followed,
		CastAgain: moved.castAgain, Position: position, IsPaused: isPaused,
	}
}

// castIntoSession moves the cast from its caster's part in from into host's part in into, sent from
// the device it is sent from, into's own: told it moved (CastMoved), as a cast that goes along at a
// join is, and handed into's film (D875 §7 item 9, an exception to D871 §3 and §5). The caller holds
// the mutex.
func (hub *Hub) castIntoSession(cast *casting, from *session, caster *member, into *session, host *member) {
	now := hub.clock.Now()
	hub.letMovedGo(from, caster, cast.id, now)
	cast.sessionID, cast.memberID = into.id, host.id
	cast.isInOwnSession = cast.senderDevice != 0 && cast.senderDevice == into.ownDevice
	cast.handed.follow(into, now)
}

// filmTakenBackBy is the session ask names, where the asking device is the one its host's device took
// the film it has on from, and that film is still on as it was put on: Take back, which moves the film
// alone (filmBack); nil for any other. The caller holds the mutex.
func (hub *Hub) filmTakenBackBy(ask HereAsk) *session {
	from, found := hub.sessions[ask.SessionID]
	if !found || !from.isOpen || from.hostUserID != ask.UserID || ask.DeviceID == 0 ||
		from.taken.fromDevice != ask.DeviceID || from.taken.fileID != from.group.fileID ||
		from.taken.putOnSeq != from.group.putOnSeq {
		return nil
	}
	return from
}

// filmBack moves the film from, the Watch Together session the asking device's film was taken into,
// has on back to the asking device's own session, from where it stands and as it stands (D875 §6, the
// owner, 2026-12-28): the guests stay with the host, whose session plays nothing until the host puts
// a film on, and whose devices are told which device took it. A cast of the host's that follows the
// move goes along, sent from the asking device; every other the host's part sends ends, movedAway. It
// returns the asking device's credential for its own session. The caller holds the mutex.
func (hub *Hub) filmBack(from *session, made madeCredential, ask HereAsk) HostedHere {
	now := hub.clock.Now()
	host := from.hostMember()
	position, isPaused := from.positionAt(now), !from.isPlayingOn()
	back := hub.ownSessionOf(*host.person, ask.DeviceID)
	backHost := back.hostMember()
	backHost.addCredential(made)
	back.setFilm(now, Played{FileID: from.group.fileID, ItemID: from.group.itemID, named: from.group.named}, position)
	back.filmPutOn(now, isPaused, backHost.id)
	to, toDevice := ask.move(), deviceNameOf(ask.ToDevice)
	ended, followed := []EndedCast{}, []int64(nil)
	for _, each := range hub.casts {
		if each.sessionID != from.id || each.memberID != host.id {
			continue
		}
		if !to.follows(each) {
			ended = append(ended, EndedCast{CastID: each.id, UserID: each.userID})
			hub.endCastMovedTo(each, toDevice)
			continue
		}
		host.letGoOfCast(each.id, each.senderDevice, ask.DeviceID, toDevice)
		each.senderDevice = ask.DeviceID
		hub.castIntoSession(each, from, host, back, backHost)
		followed = append(followed, each.id)
	}
	from.taken = filmTaken{}
	from.stop(now, host.id)
	for _, attached := range host.devices {
		attached.send(Outbound{Type: MessageFilmTaken, Device: toDevice, SessionID: back.id})
	}
	from.touch(now)
	back.touch(now)
	return HostedHere{
		SessionID: back.id, Credential: made.credential, Ended: ended, CastsFollowed: followed,
		Position: position, IsPaused: isPaused,
	}
}
