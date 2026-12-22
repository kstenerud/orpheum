// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"net/http"
	"strconv"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/api"
	"github.com/kstenerud/orpheum/internal/core/jobs"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
)

// A film its device cannot play as it is starts on its ladder, the one way to convert it, and its
// decision's address is its ladder's master playlist: not yet cut on its keyframes, it is cut on time,
// and its keyframes are read at play priority for its next start; cut, it starts on them (D260 §1,
// D344 §1, §2). Film 2, a Matroska file with TrueHD sound, cannot be played as it is by Chrome.
func TestPlayback_AFilmItsDeviceCannotPlayStartsOnItsLadderAtItsMasterPlaylist(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	user := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	master := func(started decision) string {
		return api.Prefix + "/bytes/media/chunks/" + started.MediaToken + "/master.m3u8"
	}
	before := harness.play(t, user, chrome(2))
	if before.Delivery != "hls" || before.OnLadder == nil || before.OnLadder.URL != master(before) ||
		before.URL != master(before) {
		t.Fatalf("film 2, not cut, started %+v; want it on its ladder, cut on time, at its master playlist", before)
	}
	reads := harness.openJobs(t, jobs.KindReadThrough)
	if len(reads) != 1 || reads[0].Priority != jobs.PriorityPlayNow {
		t.Errorf("the read-throughs open = %+v; want film 2's at play priority, for its ladder", reads)
	}
	err := harness.database.Write(t.Context(), func(queries *sqlcgen.Queries) error {
		return queries.UpsertVideoTimeline(t.Context(), sqlcgen.UpsertVideoTimelineParams{
			PayloadHash: []byte{0x0c, 0x0d}, KeyframesMsJSON: "[0,10000,20000]",
			BytesInEachSecondJSON: "[" + strings.Repeat("300000,", 29) + "300000]",
		})
	})
	if err != nil {
		t.Fatal(err)
	}
	after := harness.play(t, user, chrome(2))
	if after.OnLadder == nil || after.OnLadder.URL != master(after) || after.URL != master(after) {
		t.Errorf("film 2, cut, started %+v; want it on its ladder at its master playlist", after)
	}
	// The start says the share of the link its player chooses within (the constants sweep, 2026-10-20).
	if after.OnLadder != nil && after.OnLadder.LinkSharePercent != 70 {
		t.Errorf("the start's share of the link is %d%%; want the setting's 70", after.OnLadder.LinkSharePercent)
	}
}

// A playback resuming on its ladder starts where the chunk holding its saved point starts, on the
// chunk's keyframe, as a device decodes every frame from it to a later point before it shows one;
// what is saved is not moved (D626). Film 2, 20 minutes long, is cut every 10 s.
func TestPlayback_AResumeOnItsLadderStartsWhereItsChunkStarts(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	user := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	keyframes := make([]string, 120)
	for n := range keyframes {
		keyframes[n] = strconv.Itoa(n * 10_000)
	}
	err := harness.database.Write(t.Context(), func(queries *sqlcgen.Queries) error {
		return queries.UpsertVideoTimeline(t.Context(), sqlcgen.UpsertVideoTimelineParams{
			PayloadHash: []byte{0x0c, 0x0d}, KeyframesMsJSON: "[" + strings.Join(keyframes, ",") + "]",
			BytesInEachSecondJSON: "[" + strings.Repeat("300000,", 1199) + "300000]",
		})
	})
	if err != nil {
		t.Fatal(err)
	}
	first := harness.play(t, user, chrome(2))
	if sent := harness.report(t, user, first, reportBody(1, 617_000, 0)); sent.status != http.StatusOK {
		t.Fatalf("the report: %d %s", sent.status, sent.body)
	}
	resumed := harness.play(t, user, chrome(2))
	if resumed.OnLadder == nil || resumed.ResumePositionMs != 610_000 {
		t.Errorf("film 2, left at 10:17, resumes at %d ms (on its ladder: %t); want 610000, its chunk's start",
			resumed.ResumePositionMs, resumed.OnLadder != nil)
	}
}

// A start that says a window resumes on the chunk start closest to its saved point within it, ahead
// of the point too, and one saying none on the chunk holding the point; what is saved is not moved
// (D628 §1, §2). Film 2, 20 minutes long, is cut every 10 s.
func TestPlayback_AResumeOnItsLadderStartsOnTheChunkStartClosestWithinItsWindow(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	user := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	keyframes := make([]string, 120)
	for n := range keyframes {
		keyframes[n] = strconv.Itoa(n * 10_000)
	}
	err := harness.database.Write(t.Context(), func(queries *sqlcgen.Queries) error {
		return queries.UpsertVideoTimeline(t.Context(), sqlcgen.UpsertVideoTimelineParams{
			PayloadHash: []byte{0x0c, 0x0d}, KeyframesMsJSON: "[" + strings.Join(keyframes, ",") + "]",
			BytesInEachSecondJSON: "[" + strings.Repeat("300000,", 1199) + "300000]",
		})
	})
	if err != nil {
		t.Fatal(err)
	}
	first := harness.play(t, user, chrome(2))
	if sent := harness.report(t, user, first, reportBody(1, 619_700, 0)); sent.status != http.StatusOK {
		t.Fatalf("the report: %d %s", sent.status, sent.body)
	}
	windowed := chrome(2)
	windowed["startBehindMs"], windowed["startAheadMs"] = 3000, 500
	ahead := harness.play(t, user, windowed)
	if ahead.OnLadder == nil || ahead.ResumePositionMs != 620_000 {
		t.Errorf("film 2, left at 10:19.7, 3 s behind and 0.5 s ahead, resumes at %d ms (on its ladder: %t); "+
			"want 620000, the next chunk's start", ahead.ResumePositionMs, ahead.OnLadder != nil)
	}
	held := harness.play(t, user, chrome(2))
	if held.OnLadder == nil || held.ResumePositionMs != 610_000 {
		t.Errorf("film 2, left at 10:19.7, no window, resumes at %d ms (on its ladder: %t); "+
			"want 610000, the start of the chunk holding it", held.ResumePositionMs, held.OnLadder != nil)
	}
}

// A start that says where the page starts it, a place its person picked or where its video stood as
// it asks again, starts on the chunk its window chooses around that place, not around where the
// film was left (D628 §6, D633). Film 2, 20 minutes long, is cut every 10 s.
func TestPlayback_AStartAtThePagesPlaceStartsOnTheChunkItsWindowChoosesAroundIt(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	user := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	keyframes := make([]string, 120)
	for n := range keyframes {
		keyframes[n] = strconv.Itoa(n * 10_000)
	}
	err := harness.database.Write(t.Context(), func(queries *sqlcgen.Queries) error {
		return queries.UpsertVideoTimeline(t.Context(), sqlcgen.UpsertVideoTimelineParams{
			PayloadHash: []byte{0x0c, 0x0d}, KeyframesMsJSON: "[" + strings.Join(keyframes, ",") + "]",
			BytesInEachSecondJSON: "[" + strings.Repeat("300000,", 1199) + "300000]",
		})
	})
	if err != nil {
		t.Fatal(err)
	}
	first := harness.play(t, user, chrome(2))
	if sent := harness.report(t, user, first, reportBody(1, 619_700, 0)); sent.status != http.StatusOK {
		t.Fatalf("the report: %d %s", sent.status, sent.body)
	}
	picked := chrome(2)
	picked["cause"], picked["startPositionMs"] = "castOver", 302_500
	picked["startBehindMs"], picked["startAheadMs"] = 3000, 0
	started := harness.play(t, user, picked)
	if started.OnLadder == nil || started.ResumePositionMs != 300_000 {
		t.Errorf("film 2, left at 10:19.7, started at 5:02.5 3 s behind, starts at %d ms (on its ladder: %t); "+
			"want 300000, the chunk start in the window about 5:02.5",
			started.ResumePositionMs, started.OnLadder != nil)
	}
}
