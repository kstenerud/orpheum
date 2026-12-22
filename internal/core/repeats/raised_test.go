// SPDX-License-Identifier: AGPL-3.0-or-later

package repeats

import (
	"fmt"
	"log/slog"
	"slices"
	"testing"

	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/raises"
	"github.com/kstenerud/orpheum/internal/store/storetest"
)

// raiseFor makes the bench's detector read the shipped raises with the measurement raised once more,
// for sound of codec alone, and returns the version raised to.
func (bench *repeatsBench) raiseFor(codec string) int64 {
	bench.t.Helper()
	version := raises.Newest(raises.RepeatsMeasurement) + 1
	set, err := raises.Set{}.Raised(raises.RepeatsMeasurement, raises.Raise{
		Version: version, Why: "a test's: one sound's repeats are heard anew",
		Concerns: []raises.Concern{{Facts: map[string][]string{"sound.codec": {codec}}}},
	})
	if err != nil {
		bench.t.Fatal(err)
	}
	bench.repeats = New(Parts{
		Database: bench.database, Jobs: bench.jobs, Assigner: bench.sent, Nodes: connectedNodes{},
		Clock: bench.clock, Logger: slog.New(slog.DiscardHandler), Raises: set,
	})
	return int64(version)
}

// measureAll runs each comparison the sweep queues, the node hearing an intro in every video.
func (bench *repeatsBench) measureAll(introStartMs int64) {
	bench.t.Helper()
	for _, job := range bench.sweep() {
		sent := bench.run(job)
		var videos []nodeproto.VideoRepeats
		for _, video := range sent.Videos {
			videos = append(videos, nodeproto.VideoRepeats{
				FileID: video.FileID, Opening: span(introStartMs, introStartMs+60_000, 2, 2),
			})
		}
		bench.answer(job, sent, videos...)
	}
}

// versionsOf are the versions a file's bytes were measured at, oldest first.
func (bench *repeatsBench) versionsOf(fileID int64) []string {
	bench.t.Helper()
	return storetest.QueryRaw(bench.t, bench.database.Path(),
		"SELECT version FROM repeat_measurement JOIN file ON file.payload_hash = repeat_measurement.payload_hash "+
			"WHERE file.id = "+itoa(fileID)+" ORDER BY version")
}

// D649 §1, §2: a raise of the measurement concerning one sound measures again only the seasons whose
// videos' main sound it concerns; their intro found before serves until the new comparison replaces
// it, and the new measurement is kept at the version raised to; a start counts the videos owed.
func TestRepeats_ARaiseMeasuresAgainOnlyTheSeasonsItConcerns(t *testing.T) {
	t.Parallel()
	bench := newRepeatsBench(t)
	concerned, other := bench.seasonSounding(1, 2, "ac3"), bench.seasonSounding(2, 2, "aac")
	bench.measureAll(30_000)
	if queued := bench.sweep(); len(queued) != 0 {
		t.Fatalf("after both seasons were measured, the sweep queued %v; want nothing", targets(queued))
	}
	raised := bench.raiseFor("ac3")
	if owed, err := bench.repeats.CountFilesOwingAMeasurement(t.Context()); err != nil || owed != 2 {
		t.Errorf("CountFilesOwingAMeasurement = %d, %v; want the AC-3 season's two videos", owed, err)
	}
	queued := bench.sweep()
	if got, want := targets(queued), []int64{bench.seasonOfFile(concerned[0])}; !slices.Equal(got, want) {
		t.Fatalf("after a raise for AC-3 sound, the sweep queued %v; want the AC-3 season alone, %v", got, want)
	}
	before := "intro fingerprint 30000-90000 1.0"
	if got := bench.segments(concerned[0]); got != before {
		t.Errorf("before it is measured again, the season's intro is %q; want the old one, %q", got, before)
	}
	sent := bench.run(queued[0])
	bench.answer(queued[0], sent,
		nodeproto.VideoRepeats{FileID: concerned[0], Opening: span(40_000, 100_000, 2, 2)},
		nodeproto.VideoRepeats{FileID: concerned[1], Opening: span(40_000, 100_000, 2, 2)})
	if got, want := bench.segments(concerned[0]), "intro fingerprint 40000-100000 1.0"; got != want {
		t.Errorf("measured again, the season's intro is %q; want the new one, %q", got, want)
	}
	if got := bench.versionsOf(concerned[0]); len(got) != 2 || got[1] != itoa(raised) {
		t.Errorf("the AC-3 video was measured at versions %v; want its old one and %d", got, raised)
	}
	if got := bench.versionsOf(other[0]); len(got) != 1 {
		t.Errorf("the AAC video was measured at versions %v; want its one, the raise not concerning it", got)
	}
	if queued := bench.sweep(); len(queued) != 0 {
		t.Errorf("after the AC-3 season was measured again, the sweep queued %v; want nothing", targets(queued))
	}
}

// D649 §4: the seasons owed a comparison are queued in order of use: the season of the video watched
// latest first, whatever its number.
func TestRepeats_TheSeasonWatchedLatestIsMeasuredFirst(t *testing.T) {
	t.Parallel()
	bench := newRepeatsBench(t)
	first, second := bench.season(1, 2), bench.season(2, 2)
	unwatched := []int64{bench.seasonOfFile(first[0]), bench.seasonOfFile(second[0])}
	if got := targets(bench.sweep()); !slices.Equal(got, unwatched) {
		t.Fatalf("with nothing watched, the sweep queued %v; want %v", got, unwatched)
	}
	storetest.ExecRaw(t, bench.database.Path(),
		`INSERT INTO user (id, name, role_id, created_at_ms) VALUES (901, 'watcher', 1, 1)`,
		fmt.Sprintf(`INSERT INTO play_position (user_id, file_id, position_ms, report_seq, updated_at_ms,
		position_read_at_ms) VALUES (901, %d, 600000, 1, 5, 5)`, second[1]))
	if got, want := targets(bench.sweep()), []int64{unwatched[1], unwatched[0]}; !slices.Equal(got, want) {
		t.Errorf("with the second season part-way watched, the sweep queued %v; want %v", got, want)
	}
}

// D649 §6: the count a start logs is of the videos a raise owes a measurement, those measured at an
// older version than wanted; a video of the same season never measured is owed one by no raise.
func TestCountFilesOwingAMeasurement_CountsOnlyTheVideosARaiseOwes(t *testing.T) {
	t.Parallel()
	bench := newRepeatsBench(t)
	season := bench.seasonSounding(1, 2, "ac3")
	bench.measureAll(30_000)
	bench.raiseFor("ac3")
	storetest.ExecRaw(t, bench.database.Path(), "DELETE FROM repeat_measurement WHERE payload_hash = "+
		"(SELECT payload_hash FROM file WHERE id = "+itoa(season[1])+")")
	if owed, err := bench.repeats.CountFilesOwingAMeasurement(t.Context()); err != nil || owed != 1 {
		t.Errorf("CountFilesOwingAMeasurement = %d, %v; want the one video measured at the older version", owed, err)
	}
}
