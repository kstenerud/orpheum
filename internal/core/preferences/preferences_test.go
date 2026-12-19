// SPDX-License-Identifier: AGPL-3.0-or-later

package preferences

import (
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
	"github.com/kstenerud/orpheum/internal/store/storetest"
)

func TestMatchingTrack_PrefersTheSameKindThenTheSameTitle(t *testing.T) {
	t.Parallel()
	track := func(id int64, language string, kind Kind, title string) Track {
		return Track{TrackRef{StreamID: id}, Description{Language: language, Kind: kind, ContainerTitle: title}}
	}
	tracks := []Track{
		track(1, "fr", KindHearingImpaired, "Full"),
		track(2, "en", KindForced, "Full"),
		track(3, "en", KindPlain, "Signs"),
		track(4, "en", KindHearingImpaired, ""),
		track(5, "en", KindHearingImpaired, "Full"),
	}
	for _, tc := range []struct {
		name   string
		chosen Description
		want   int64
	}{
		{"the same language, kind and title", Description{"en", KindHearingImpaired, "Full"}, 5},
		{"the same kind before the same title", Description{"en", KindPlain, "Full"}, 3},
		{"the same title when no track is of the kind", Description{"en", KindCommentary, "Full"}, 2},
		{"no track in the language", Description{"de", KindPlain, ""}, 0},
	} {
		got := matchingTrack(tracks, tc.chosen, isSameTag)
		if (got == nil && tc.want != 0) || (got != nil && got.StreamID != tc.want) {
			t.Errorf("%s: matched %+v, want stream %d", tc.name, got, tc.want)
		}
	}
}

func TestWorkTrack_MatchesTheLanguageExactlyFirstThenByItsPrimarySubtag(t *testing.T) {
	t.Parallel()
	track := func(id int64, language string) Track {
		return Track{TrackRef{StreamID: id}, Description{Language: language, Kind: KindPlain}}
	}
	for _, tc := range []struct {
		name   string
		tracks []Track
		chosen string
		want   int64
	}{
		{"en-GB finds an en track", []Track{track(1, "fr"), track(2, "en")}, "en-GB", 2},
		{"en finds an en-GB track", []Track{track(1, "fr"), track(2, "en-GB")}, "en", 2},
		{"an exact match first", []Track{track(1, "en"), track(2, "en-GB"), track(3, "en-US")}, "en-GB", 2},
		{"an exact match first, the other way", []Track{track(1, "en-GB"), track(2, "en")}, "en", 2},
		{"another region of the language", []Track{track(1, "pt-PT"), track(2, "de")}, "pt-BR", 1},
		{"no track of the language", []Track{track(1, "fr"), track(2, "de")}, "en-GB", 0},
	} {
		got := workTrack(tc.tracks, Description{Language: tc.chosen, Kind: KindPlain})
		if (got == nil && tc.want != 0) || (got != nil && got.StreamID != tc.want) {
			t.Errorf("%s: matched %+v, want stream %d", tc.name, got, tc.want)
		}
	}
}

func TestKeepUsed_LeavesAChoiceMadeInTheFile(t *testing.T) {
	t.Parallel()
	database := storetest.OpenMigrated(t)
	service := NewService(database, clocktest.NewFake(time.Date(2026, 9, 30, 12, 0, 0, 0, time.UTC)))
	userID := storetest.InsertUser(t, database, "alice", "admin")
	const fileID = 6
	french := Track{TrackRef{StreamID: 9}, Description{Language: "fr", Kind: KindPlain}}
	english := Track{TrackRef{StreamID: 8}, Description{Language: "en", Kind: KindPlain}}
	tracks := Tracks{Subtitles: []Track{english, french}}
	err := database.Write(t.Context(), func(queries *sqlcgen.Queries) error {
		if err := service.ChooseSubtitle(t.Context(), queries, userID, fileID, Used{TrackRef: french.TrackRef},
			tracks.Subtitles); err != nil {
			return err
		}
		return service.KeepUsed(t.Context(), queries, userID, fileID, usedTrack(english), nil)
	})
	if err != nil {
		t.Fatal(err)
	}
	prefs, err := service.ForFile(t.Context(), database.Read(), userID, 0, fileID, tracks)
	if err != nil {
		t.Fatal(err)
	}
	if prefs.Subtitle == nil || *prefs.Subtitle != french.TrackRef {
		t.Errorf("the file starts with %+v, want the French chosen in it, not what a playback used before",
			prefs.Subtitle)
	}
}

// A Show debug tools kept on the account before it became an admin's switch on each device (R72,
// D755 §4) is read by nothing: a person's switches read as they would without it, the stored row
// harmless where staging and production kept one.
func TestSwitches_AShowDebugToolsStoredOnTheAccountIsHarmless(t *testing.T) {
	t.Parallel()
	database := storetest.OpenMigrated(t)
	service := NewService(database, clocktest.NewFake(time.Date(2026, 12, 19, 12, 0, 0, 0, time.UTC)))
	userID := storetest.InsertUser(t, database, "alice", "admin")
	err := database.Write(t.Context(), func(queries *sqlcgen.Queries) error {
		return queries.SetPreference(t.Context(), sqlcgen.SetPreferenceParams{
			UserID: userID, Scope: scopeUser, ScopeID: 0, Axis: "debug_tools", ValueJSON: valueTrue, SetAt: 1,
		})
	})
	if err != nil {
		t.Fatal(err)
	}
	switches, err := service.Switches(t.Context(), userID)
	if err != nil {
		t.Fatal(err)
	}
	if want := (Switches{IsLevellingOn: true, IsAutoplayOn: true}); switches != want {
		t.Errorf("switches %+v, want the starting %+v", switches, want)
	}
}

// A library's sort X5 kept on the account before the owner withdrew it (D470 §1) is read by nothing:
// a person's switches, the libraries they leave out and a file's choices read as they would without
// it, the stored row harmless where staging and production kept one. So are the rights a host's last
// Watch Together link gave, kept before a guest's control started off at every join (R24, D752 §7).
func TestPreferences_AWithdrawnLibrarySortStoredIsHarmless(t *testing.T) {
	t.Parallel()
	database := storetest.OpenMigrated(t)
	service := NewService(database, clocktest.NewFake(time.Date(2026, 11, 13, 12, 0, 0, 0, time.UTC)))
	userID := storetest.InsertUser(t, database, "alice", "admin")
	err := database.Write(t.Context(), func(queries *sqlcgen.Queries) error {
		for _, scope := range []struct {
			name string
			id   int64
		}{{"library", 1}, {scopeUser, 0}} {
			if err := queries.SetPreference(t.Context(), sqlcgen.SetPreferenceParams{
				UserID: userID, Scope: scope.name, ScopeID: scope.id, Axis: "library_sort",
				ValueJSON: `{"sort":"released","order":"ascending"}`, SetAt: 1,
			}); err != nil {
				return err
			}
		}
		for _, axis := range []string{"link_can_play_pause", "link_can_seek", "link_can_next"} {
			if err := queries.SetPreference(t.Context(), sqlcgen.SetPreferenceParams{
				UserID: userID, Scope: scopeUser, Axis: axis, ValueJSON: valueTrue, SetAt: 1,
			}); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	switches, err := service.Switches(t.Context(), userID)
	if err != nil {
		t.Fatal(err)
	}
	if want := (Switches{IsLevellingOn: true, IsAutoplayOn: true}); switches != want {
		t.Errorf("switches %+v, want the starting %+v", switches, want)
	}
	if leftOut, err := service.LeftOutOfHome(t.Context(), userID); err != nil || len(leftOut) != 0 {
		t.Errorf("left out of Home: %v, %v; want none and no error", leftOut, err)
	}
	if _, err := service.ForFile(t.Context(), database.Read(), userID, 0, 6, Tracks{}); err != nil {
		t.Errorf("a file's starting choices: %v", err)
	}
}
