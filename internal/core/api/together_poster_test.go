// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/api"
	"github.com/kstenerud/orpheum/internal/core/together"
	"github.com/kstenerud/orpheum/internal/store/storetest"
)

// A guest by link alone, who reads no title, is told what the session plays is called, its poster
// and its length, in the group; and their membership, by its cookie or its header, fetches that
// poster and no other image of the host's libraries; with no credential the image asks for a sign-in
// (D762).
func TestTogether_AGuestByLinkIsToldTheFilmsNameAndSeesItsPosterAlone(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	harness.fileFilmAsTitle(t, "Metropolis")
	poster, backdrop := strings.Repeat("a1", 32), strings.Repeat("b2", 32)
	storetest.ExecRaw(t, harness.databasePath,
		`INSERT INTO artwork (item_id, kind, source, source_ref, source_sha256, is_chosen, removed_at_ms) VALUES
		 (10, 'poster', 'tmdb', '/p.jpg', X'`+poster+`', 0, NULL),
		 (10, 'backdrop', 'tmdb', '/b.jpg', X'`+backdrop+`', 0, NULL)`,
		`UPDATE file_probe SET probe_json = json_set(probe_json, '$.format.durationMs', 600000),`+
			` duration_ms = 600000 WHERE file_id = 1`)
	for _, sha256 := range []string{poster, backdrop} {
		if err := harness.directories.WriteArt(sha256, "portrait-s.webp", []byte("RIFF....WEBP")); err != nil {
			t.Fatal(err)
		}
	}
	opened := harness.openTogether(t, admin)
	membership := harness.joinByLink(t, admin, opened.Body.SessionID, "my partner", "Anna")
	host := harness.dialTogether(t, opened.Body.MembershipCredential)
	host.awaitWelcome()
	viewer := harness.dialTogether(t, membership.Body.MembershipCredential)
	viewer.awaitWelcome()
	credential := membership.Body.MembershipCredential
	imageOf := func(sha256 string) string { return api.Prefix + "/bytes/art/" + sha256 + "/portrait-s.webp" }
	if status := harness.viewerBytes(t, imageOf(poster), credential); status != 404 {
		t.Errorf("the poster with nothing on = %d; want 404", status)
	}
	host.send(together.Inbound{Type: together.MessageCommand, Command: together.CommandChangeItem, FileID: 1})
	host.send(together.Inbound{Type: together.MessageState, IsPlaying: true, FileID: 1})
	told := viewer.awaitGroup(together.GroupPlaying)
	for told.Group.FileID != 1 {
		told = viewer.awaitGroup(together.GroupPlaying)
	}
	if told.Group.FilmName != "Metropolis" || told.Group.PosterSha256 != poster || told.Group.DurationMs != 600_000 {
		t.Errorf("the guest is told %+v; want the film's name, its poster and its length", told.Group)
	}
	if status := harness.viewerBytes(t, imageOf(poster), credential); status != 200 {
		t.Errorf("the film's poster by the guest's cookie = %d; want 200", status)
	}
	if status := harness.viewerBytesByHeader(t, imageOf(poster), "", credential); status != 200 {
		t.Errorf("the film's poster by the guest's header = %d; want 200", status)
	}
	if status := harness.viewerBytes(t, imageOf(backdrop), credential); status != 404 {
		t.Errorf("another image of the film by the guest's cookie = %d; want 404", status)
	}
	if status := harness.viewerBytesByHeader(t, imageOf(poster), "", ""); status != 401 {
		t.Errorf("the poster with no credential = %d; want 401", status)
	}
}
