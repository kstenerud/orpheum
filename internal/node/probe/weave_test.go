// SPDX-License-Identifier: AGPL-3.0-or-later

package probe

import (
	"errors"
	"fmt"
	"slices"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/node/execx"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// idetSummary is the end of FFmpeg's log after idet judged pictures: its repeated fields, top and
// bottom, and its multi-frame counts, top first, bottom first and progressive, as FFmpeg 8 writes them.
func idetSummary(top, bottom, topFirst, bottomFirst, progressive int) string {
	return fmt.Sprintf("[Parsed_idet_0 @ 0x5581] Repeated Fields: Neither: %5d Top: %5d Bottom: %5d\n"+
		"[Parsed_idet_0 @ 0x5581] Single frame detection: TFF: %5d BFF: %5d Progressive: %5d Undetermined: %5d\n"+
		"[Parsed_idet_0 @ 0x5581] Multi frame detection: TFF: %5d BFF: %5d Progressive: %5d Undetermined: %5d\n",
		topFirst+bottomFirst+progressive-top-bottom, top, bottom,
		topFirst, bottomFirst, progressive, 0, topFirst, bottomFirst, progressive, 0)
}

// lookWith is a look at the pixels of stream 1 of a film 100 s long, each place's run logging log.
func lookWith(t *testing.T, log string) (nodeproto.FieldsSampled, []testutil.FakeCall, error) {
	t.Helper()
	fake := testutil.InstallFakeFFmpeg(t, testutil.FakeReply{Stderr: log})
	runner, err := execx.NewRunner(fake.Directory)
	if err != nil {
		t.Fatal(err)
	}
	looked, err := NewProber(runner, time.Minute).LookAtFields(
		t.Context(), execx.Film{Path: "/media/film.mp4"}, 1, 100_000)
	return looked, fake.Calls(t), err
}

// D721: a place more than half of whose pictures idet finds woven makes the film woven, in the field
// order most have; a fifth with a field repeated makes it telecined, and so interlaced; a place of
// progressive pictures, or one half woven alone, finds nothing.
func TestLookAtFields_FindsWovenAndTelecinedPictures(t *testing.T) {
	t.Parallel()
	for _, test := range []struct {
		name string
		log  string
		want nodeproto.FieldsSampled
	}{
		{"progressive", idetSummary(0, 0, 0, 0, 51), nodeproto.FieldsSampled{}},
		{"woven, top first", idetSummary(0, 0, 51, 0, 0), nodeproto.FieldsSampled{FieldOrder: "tt"}},
		{"woven, bottom first", idetSummary(0, 0, 2, 40, 9), nodeproto.FieldsSampled{FieldOrder: "bb"}},
		{"half woven", idetSummary(0, 0, 25, 0, 25), nodeproto.FieldsSampled{}},
		{
			"telecined", idetSummary(10, 10, 47, 0, 4),
			nodeproto.FieldsSampled{FieldOrder: "tt", IsTelecined: true},
		},
		{
			"telecined, read as progressive", idetSummary(5, 5, 0, 0, 50),
			nodeproto.FieldsSampled{FieldOrder: "tt", IsTelecined: true},
		},
		{"a field repeated now and then", idetSummary(4, 5, 0, 0, 50), nodeproto.FieldsSampled{}},
	} {
		t.Run(test.name, func(t *testing.T) {
			t.Parallel()
			looked, _, err := lookWith(t, "frame=   51 fps=0.0 q=-0.0 Lsize=N/A\n"+test.log)
			if err != nil || looked != test.want {
				t.Errorf("the look = %+v, %v; want %+v", looked, err, test.want)
			}
		})
	}
}

// D721: a look decodes fifty pictures of the picture's stream alone at each of the probe's five places,
// the middle of each fifth of the film from its start, through idet into nothing; a look whose runs
// decode no picture says so.
func TestLookAtFields_LooksAtFiftyPicturesAtTheProbesFivePlaces(t *testing.T) {
	t.Parallel()
	_, calls, err := lookWith(t, idetSummary(0, 0, 0, 0, 50))
	if err != nil {
		t.Fatal(err)
	}
	var places []string
	for _, call := range calls {
		arguments := call.Arguments
		at := slices.Index(arguments, "-ss")
		if at < 0 || !slices.Contains(arguments, "idet") {
			t.Fatalf("a run %q is not a look from a place through idet", arguments)
		}
		places = append(places, arguments[at+1])
		if index := slices.Index(arguments, "-map"); index < 0 || arguments[index+1] != "0:1" {
			t.Errorf("the look's arguments %q do not take the picture's stream alone", arguments)
		}
		if index := slices.Index(arguments, "-frames:v"); index < 0 || arguments[index+1] != "50" {
			t.Errorf("the look's arguments %q do not decode fifty pictures", arguments)
		}
	}
	if want := []string{"10.000", "30.000", "50.000", "70.000", "90.000"}; !slices.Equal(places, want) {
		t.Errorf("the look read from %q; want %q", places, want)
	}

	if _, _, err := lookWith(t, "nothing was decoded\n"); !errors.Is(err, ErrNoPictureSampled) {
		t.Errorf("a look that decoded no picture = %v; want ErrNoPictureSampled", err)
	}
}
