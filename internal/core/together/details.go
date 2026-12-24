// SPDX-License-Identifier: AGPL-3.0-or-later

package together

// MemberDetail is a member as their host sees them: with the note of the link they joined by.
type MemberDetail struct {
	ID       int64
	Name     string
	HostNote string
	IsHost   bool
}

// Details is a session as its host sees it: its links and members, with the host's notes, and
// what plays.
type Details struct {
	SessionID int64
	Links     []LinkView
	Members   []MemberDetail
	Group     GroupView
}

// DetailsOf is the session sessionID, for its host.
func (hub *Hub) DetailsOf(sessionID, hostUserID int64) (Details, error) {
	hub.mutex.Lock()
	defer hub.unlockNothingToTell()
	hosted, err := hub.hostedSession(sessionID, hostUserID)
	if err != nil {
		return Details{}, err
	}
	now := hub.clock.Now()
	details := Details{SessionID: hosted.id, Group: *hosted.groupView(now)}
	for _, each := range hosted.links {
		if each.usedBy == 0 && !each.waits(now) {
			continue // expired: EndStale has not yet removed it
		}
		details.Links = append(details.Links, LinkView{
			ID: each.id, HostNote: each.hostNote, Secret: each.made.Secret, Link: each.made.String(),
			UsedBy:    each.usedBy,
			JoinOrder: each.joinOrder, MadeAt: each.madeAt, ExpiresAt: each.expiresAt,
		})
	}
	for _, each := range hosted.members {
		details.Members = append(details.Members, MemberDetail{
			ID: each.id, Name: each.name, HostNote: each.hostNote, IsHost: each.isHost,
		})
	}
	return details, nil
}
