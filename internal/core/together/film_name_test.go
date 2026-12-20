// SPDX-License-Identifier: AGPL-3.0-or-later

package together

import (
	"context"
	"strconv"
	"testing"
)

// namedAsItsID names each film of hostUserID "film <id>", with a poster and a length of its own;
// another user's are unnamed.
func namedAsItsID(hostUserID int64) NamesFilm {
	return func(_ context.Context, userID int64, on Played) FilmName {
		if userID != hostUserID {
			return FilmName{}
		}
		id := strconv.FormatInt(on.FileID, 10)
		return FilmName{Name: "film " + id, PosterSha256: "poster-of-" + id, DurationMs: on.FileID * 60_000}
	}
}

// A film put on is named in the group a member is told, by the host's libraries: its name, its poster
// and its length, for a guest by link alone, who cannot read its title; the next one put on is named
// afresh, and once stopped none is named; and the viewer the membership names may see that poster
// (D762).
func TestHub_TheGroupNamesTheFilmPutOnForAGuestWhoCannotReadIt(t *testing.T) {
	t.Parallel()
	stage := newStage(t)
	stage.hub.NamesFilmsBy(namedAsItsID(stage.owner.UserID))
	stage.hub.MovesAlongBy(neighbourOneAlong(stage.owner.UserID))
	host, _ := stage.attach(t, stage.opened.MembershipCredential, RoleVideo)
	joined := stage.join(t)
	_, guestBox := stage.attach(t, joined.MembershipCredential, RoleVideo)
	stage.command(t, host, CommandChangeItem, 7)
	if group := guestBox.last(MessageGroup).Group; group.FilmName != "film 7" || group.PosterSha256 != "poster-of-7" ||
		group.DurationMs != 420_000 {
		t.Errorf("the guest is told %+v; want film 7 named, its poster and 7 minutes", group)
	}
	if viewer, isViewer := stage.hub.ViewerOf(joined.MembershipCredential); !isViewer ||
		viewer.PosterSha256 != "poster-of-7" {
		t.Errorf("the guest's viewer %+v (%v); want poster-of-7, the film's poster", viewer, isViewer)
	}
	stage.command(t, host, CommandNext, 0)
	if group := guestBox.last(MessageGroup).Group; group.FileID != 8 || group.FilmName != "film 8" ||
		group.PosterSha256 != "poster-of-8" {
		t.Errorf("after next the guest is told %+v; want film 8 named, and its poster", group)
	}
	stage.command(t, host, CommandStop, 0)
	if group := guestBox.last(MessageGroup).Group; group.FilmName != "" || group.PosterSha256 != "" ||
		group.DurationMs != 0 {
		t.Errorf("once stopped the guest is told %+v; want no film named", group)
	}
	if viewer, _ := stage.hub.ViewerOf(joined.MembershipCredential); viewer.PosterSha256 != "" {
		t.Errorf("once stopped the guest's viewer may see poster %q; want none", viewer.PosterSha256)
	}
}
