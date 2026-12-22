// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"slices"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/together"
	"github.com/kstenerud/orpheum/internal/store/storetest"
)

// A guest by link alone is told the second line of what the session plays beside its name: an
// episode's show and its season and episode numbers, and a film's year and first two genres, no
// more (D787 §9).
func TestTogether_AGuestByLinkIsToldTheSecondLineOfWhatPlays(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	harness.shelve(t)
	storetest.ExecRaw(t, harness.databasePath,
		`INSERT INTO genre (id, name, name_key) VALUES
		 (1, 'Crime', 'crime'), (2, 'Drama', 'drama'), (3, 'Noir', 'noir')`,
		`INSERT INTO item_genre (item_id, genre_id, ordinal) VALUES (10, 1, 0), (10, 2, 1), (10, 3, 2)`)
	opened := harness.openTogether(t, admin)
	membership := harness.joinByLink(t, admin, opened.Body.SessionID, "my partner", "Anna")
	host := harness.dialTogether(t, opened.Body.MembershipCredential)
	host.awaitWelcome()
	viewer := harness.dialTogether(t, membership.Body.MembershipCredential)
	viewer.awaitWelcome()
	playing := func(fileID int64) together.GroupView {
		host.send(together.Inbound{Type: together.MessageCommand, Command: together.CommandChangeItem, FileID: fileID})
		host.send(together.Inbound{Type: together.MessageState, IsPlaying: true, FileID: fileID})
		told := viewer.awaitGroup(together.GroupPlaying)
		for told.Group.FileID != fileID {
			told = viewer.awaitGroup(together.GroupPlaying)
		}
		return *told.Group
	}
	episode := playing(2)
	if episode.ShowName != "Brass Arena" || episode.SeasonNumber != 1 || episode.EpisodeNumber != 1 ||
		episode.Year != 0 || len(episode.Genres) != 0 {
		t.Errorf("the guest is told %+v of an episode; want its show, season 1 and episode 1 alone", episode)
	}
	film := playing(1)
	if film.Year != 1995 || !slices.Equal(film.Genres, []string{"Crime", "Drama"}) || film.ShowName != "" ||
		film.SeasonNumber != 0 || film.EpisodeNumber != 0 {
		t.Errorf("the guest is told %+v of a film; want its year and its first two genres alone", film)
	}
}
