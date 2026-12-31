// SPDX-License-Identifier: AGPL-3.0-or-later

package raises

import (
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/internal/nodeproto"
)

// interlacedRaise is raises of the quality recipe whose third concerns an interlaced MPEG-2 picture
// in a transport stream, or a picture with no field order said.
const interlacedRaise = `"qualityRecipe": {"what": "w", "of": "file", "raises": [{"version": 1, "why": "a"}, ` +
	`{"version": 2, "why": "b"}, {"version": 3, "why": "c", "concerns": [` +
	`{"facts": {"picture.codec": ["mpeg2video"], "picture.video.fieldOrder": ["tt", "bb"], ` +
	`"format.formatNames": ["mpegts"]}}, {"facts": {"picture.video.fieldOrder": [""]}}]}]}`

// TestWanted_AFileNoRaiseConcernsKeepsTheOlderVersion: a raise concerning other files leaves a
// file's work wanted at the raise before it, so a file made at 2 owes nothing.
func TestWanted_AFileNoRaiseConcernsKeepsTheOlderVersion(t *testing.T) {
	t.Parallel()
	document := mustRead(t, interlacedRaise)
	progressive := pictureProbe("h264", "progressive", "mov,mp4")
	for name, probe := range map[string]nodeproto.Probe{
		"a progressive picture":             progressive,
		"an interlaced picture not in a TS": pictureProbe("mpeg2video", "tt", "mpeg"),
		"an interlaced H.264 in a TS":       pictureProbe("h264", "tt", "mpegts"),
	} {
		if got := document.wanted(QualityRecipe, mustFacts(t, probe)); got != 2 {
			t.Errorf("%s: wanted = %d; want 2, the raise before the one concerning other files", name, got)
		}
	}
	// A kind whose raises concern every file wants each at its newest.
	if got := document.wanted(Trickplay, mustFacts(t, progressive)); got != 1 {
		t.Errorf("wanted(trickplay) = %d; want 1", got)
	}
}

// TestWanted_AFileARaiseConcernsWantsIt: a file any concern of a raise matches is wanted at it:
// every fact of one concern matched, a list by any member, and "" by a fact the file has not.
func TestWanted_AFileARaiseConcernsWantsIt(t *testing.T) {
	t.Parallel()
	document := mustRead(t, interlacedRaise)
	for name, probe := range map[string]nodeproto.Probe{
		"an interlaced MPEG-2 in a TS":  pictureProbe("mpeg2video", "bb", "mpegts"),
		"a picture with no field order": pictureProbe("h264", "", "mov,mp4"),
		"a file with no picture at all": {Format: nodeproto.ProbeFormat{FormatNames: []string{"mp3"}}},
	} {
		if got := document.wanted(QualityRecipe, mustFacts(t, probe)); got != 3 {
			t.Errorf("%s: wanted = %d; want 3, the raise concerning it", name, got)
		}
	}
	// The shipped raises concern every Matroska file, so each is wanted at the newest, and owes below
	// it; an MP4 file is not concerned by the newest, which holds a hole in a picture (D904).
	facts := mustFacts(t, pictureProbe("h264", "progressive", "matroska,webm"))
	newest := Newest(QualityRecipe)
	if got := Wanted(QualityRecipe, facts); got != newest {
		t.Errorf("Wanted(quality) = %d; want the newest, %d", got, newest)
	}
	if !Owed(QualityRecipe, facts, newest-1) || Owed(QualityRecipe, facts, newest) {
		t.Error("Owed: want a file owing below the newest and nothing at it")
	}
	if got := Wanted(QualityRecipe, mustFacts(t, pictureProbe("h264", "progressive", "mov,mp4"))); got != newest-1 {
		t.Errorf("Wanted(quality) of an MP4 file = %d; want %d, the newest concerning it", got, newest-1)
	}
	// A sound's work sees the sound asked of.
	sound := mustRead(t, `"loudnessRecipe": {"what": "w", "of": "sound", "raises": [{"version": 1, "why": "a"}, `+
		`{"version": 2, "why": "b", "concerns": [{"facts": {"sound.audio.channelLayout": ["5.1(side)"]}}]}]}`)
	probe := everyFactProbe()
	soundFacts, err := FactsOfSound(probe, 1)
	if err != nil {
		t.Fatal(err)
	}
	if got := sound.wanted(LoudnessRecipe, soundFacts); got != 2 {
		t.Errorf("wanted(loudness) of a 5.1 sound = %d; want 2", got)
	}
	if got := sound.wanted(LoudnessRecipe, mustFacts(t, probe)); got != 1 {
		t.Errorf("wanted(loudness) of no sound = %d; want 1", got)
	}
}

// TestConcernText_SaysWhichFilesInWords: a raise's concern is said with each fact and value, a list
// by "has", a fact the file has not as "none", and its concerns joined by "or".
func TestConcernText_SaysWhichFilesInWords(t *testing.T) {
	t.Parallel()
	raises := mustRead(t, interlacedRaise).Kinds[QualityRecipe].Raises
	want := "files whose format.formatNames has mpegts and whose picture.codec is mpeg2video and " +
		"whose picture.video.fieldOrder is tt or bb; or files whose picture.video.fieldOrder is none"
	if got := raises[2].ConcernText(); got != want {
		t.Errorf("ConcernText = %q;\nwant %q", got, want)
	}
	if got := raises[0].ConcernText(); got != "every file" {
		t.Errorf("ConcernText of the first = %q; want every file", got)
	}
	newest := Newest(QualityRecipe)
	if got := Since(QualityRecipe, newest-1); len(got) != 1 || got[0].Version != newest {
		t.Errorf("Since(quality, newest-1) = %v; want the newest raise alone", got)
	}
}

func mustRead(t *testing.T, kind string) raisesDocument {
	t.Helper()
	document, err := readRaises(withKind(t, kind))
	if err != nil {
		t.Fatal(err)
	}
	return document
}

func mustFacts(t *testing.T, probe nodeproto.Probe) Facts {
	t.Helper()
	facts, err := FactsOf(probe)
	if err != nil {
		t.Fatal(err)
	}
	return facts
}

// pictureProbe is a file of one picture of a codec and field order, in a container of format names
// joined by commas.
func pictureProbe(codec, fieldOrder, formatNames string) nodeproto.Probe {
	return nodeproto.Probe{
		Format: nodeproto.ProbeFormat{FormatNames: strings.Split(formatNames, ","), DurationMs: 60_000},
		Streams: []nodeproto.ProbeStream{{
			StreamIndex: 0, Kind: "video", Codec: codec,
			Video: nodeproto.ProbeVideo{Width: 720, Height: 576, FieldOrder: fieldOrder},
		}},
	}
}
