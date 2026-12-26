// SPDX-License-Identifier: AGPL-3.0-or-later

package together

// Viewer is a member who is not the host, as their player plays: the film the session plays now,
// and whose libraries it must be in, the host's (D246 §3, D243 §4).
type Viewer struct {
	SessionID  int64
	MemberID   int64
	HostUserID int64
	// FileID is what the session plays now, or 0 while nothing does, and ItemID the title it plays
	// as (Played).
	FileID int64
	ItemID int64
	// PosterSha256 is the poster of what the session plays, the one image of the host's libraries the
	// viewer may see (D762); "" for none. StillSha256 is the picture shown in its place where it has
	// none, the one other image the viewer may see.
	PosterSha256 string
	StillSha256  string
	// Rights are what the viewer may do to playback, their link's (D271 §4).
	Rights Rights
	// PersonUserID is the member's person, once any of their devices joined signed in, whose
	// watching the viewer's playback records (D191, D243 §2); 0 for a guest by link alone.
	PersonUserID int64
}

// ViewerOf is the viewer a membership credential names, while the membership lasts; false for an
// unknown credential and for the host's, who plays as themselves.
func (hub *Hub) ViewerOf(credential string) (Viewer, bool) {
	return hub.viewerByCredential(credential)
}

// viewerByCredential is the viewer a membership credential names, for ViewerOf and ViewerHeldBy.
func (hub *Hub) viewerByCredential(credential string) (Viewer, bool) {
	hub.mutex.Lock()
	defer hub.unlockNothingToTell()
	viewed, viewing := hub.memberByCredential(credential)
	if viewing == nil || viewing.isHost {
		return Viewer{}, false
	}
	viewer := Viewer{
		SessionID: viewed.id, MemberID: viewing.id, HostUserID: viewed.hostUserID, FileID: viewed.group.fileID,
		ItemID: viewed.group.itemID, PosterSha256: viewed.group.named.PosterSha256,
		StillSha256: viewed.group.named.StillSha256, Rights: viewing.rightsHeld(),
	}
	if viewing.person != nil {
		viewer.PersonUserID = viewing.person.UserID
	}
	return viewer, true
}
