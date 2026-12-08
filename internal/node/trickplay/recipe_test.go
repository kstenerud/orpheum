// SPDX-License-Identifier: AGPL-3.0-or-later

package trickplay

import (
	"testing"

	"github.com/kstenerud/orpheum/internal/node/execx"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/raises"
	"github.com/kstenerud/orpheum/internal/raises/raisestest"
)

// sheetArgumentsByRecipe is a hash of the FFmpeg arguments the node builds for the sheets of a fixed
// set of commands at each nodeproto.TrickplayRecipe (D536). A version is added here with each raise
// of it, and never changed after.
var sheetArgumentsByRecipe = map[int]string{
	// 1 is the first recipe (trickplay.md §3).
	1: "df3c59ab3a97ca176d3e30827869fa24df25334d0ab76bb51f2570cef2059e80",
}

// everyFrameArgumentsByRecipe is the same hash of the arguments of the run that decodes every frame,
// which a film FFmpeg fails by its keyframes alone is made by (everyFrame). Recipe 1 had none until
// 2026-11-28: a film it makes had no sheet before, so none made before is served as its.
var everyFrameArgumentsByRecipe = map[int]string{
	1: "e42b7e49f0bba5060cc1b242c09d7606750ce773309f0b7ed0d1e2cca6c0cfa9",
}

// TestTrickplayRecipe_IsRaisedWithAnyChangeToItsArguments holds that the FFmpeg arguments of a run of
// sheets are the ones nodeproto.TrickplayRecipe was raised for (D536): a change to how the pictures
// are chosen, scaled, laid or encoded without raising it, which would serve sheets made before as
// this recipe's, or a raise without its arguments recorded, fails.
func TestTrickplayRecipe_IsRaisedWithAnyChangeToItsArguments(t *testing.T) {
	t.Parallel()
	for _, kind := range []struct {
		what     string
		frames   decoding
		recorded map[int]string
	}{
		{"its keyframes alone", keyframesAlone, sheetArgumentsByRecipe},
		{"every frame", everyFrame, everyFrameArgumentsByRecipe},
	} {
		got := hashOfArguments(kind.frames)
		if want, recorded := kind.recorded[nodeproto.TrickplayRecipe]; !recorded || want != got {
			t.Errorf("a trickplay run's arguments, decoding %s, are %s; TrickplayRecipe %d records %q. Changing "+
				"how sheets are made raises nodeproto.TrickplayRecipe, and the new version's arguments are "+
				"recorded", kind.what, got, nodeproto.TrickplayRecipe, want)
		}
	}
}

// sheetArgumentsByFixture is the hash of each of sheetFixtures' arguments, decoding each way, at
// each version of the recipe wanted of its file (D649 §7). A version is added for a fixture with each
// raise that concerns it, and never changed after.
var sheetArgumentsByFixture = map[string]map[int]string{
	"an H.264 picture every 10 s, its keyframes alone": {
		1: "b51e1d3594336a5173a9c34e57c62fabc1cffc3bc0a5dfee09632110d33895c9",
	},
	"an H.264 picture every 10 s, every frame": {
		1: "6ff4ff74b9b5bad0d72a43034d56a4d20ea23418640c00385c1814c7ea882572",
	},
	"an HEVC picture every 2.5 s, its keyframes alone": {
		1: "a6d46ce006388637fc80a34614e17e94307a93a76c892946b685e15ad7c0d83f",
	},
	"an HEVC picture every 2.5 s, every frame": {
		1: "0d6da1c6f6fd37b29fa8cb9e07c6b47f1ea734a4604f6eaa6311fefa62f198d3",
	},
}

// sheetFixture is a run of sheets the recipe's tests build, and the facts of the file it stands for.
type sheetFixture struct {
	name    string
	facts   raises.Facts
	command nodeproto.MakeTrickplay
	first   int
}

// sheetFixtures are the runs whose arguments stand for the recipe, of a Matroska film's picture.
func sheetFixtures() []sheetFixture {
	matroska := func(codec string) raises.Facts {
		return raises.Facts{"format.formatNames": `["matroska","webm"]`, "picture.codec": `"` + codec + `"`}
	}
	return []sheetFixture{
		{"an H.264 picture every 10 s", matroska("h264"), nodeproto.MakeTrickplay{
			IntervalMs: 10000, PictureWidth: 320, SheetColumns: 10, SheetRows: 10, WebPQuality: 60,
		}, 0},
		{"an HEVC picture every 2.5 s", matroska("hevc"), nodeproto.MakeTrickplay{
			VideoStreamIndex: 2, IntervalMs: 2500, PictureWidth: 240, SheetColumns: 5, SheetRows: 4, WebPQuality: 75,
		}, 3},
	}
}

// arguments are the FFmpeg arguments of fixture's run, decoding frames.
func (fixture sheetFixture) arguments(frames decoding) []string {
	return makeArguments(execx.Film{Path: "/films/a.mkv"}.Input(), fixture.command, fixture.first, frames)
}

// hashOfArguments is the hash of the arguments of a fixed set of commands, decoding frames.
func hashOfArguments(frames decoding) string {
	var runs [][]string
	for _, fixture := range sheetFixtures() {
		runs = append(runs, fixture.arguments(frames))
	}
	return raisestest.HashOf(runs...)
}

// TestTrickplayRecipe_HoldsEachRaiseToTheFilesItConcerns holds each run's arguments, decoding each
// way, to the version of the recipe wanted of its file (D649 §7): a change to a run the newest raise
// does not concern fails, as its file keeps the sheets made before; one it concerns is recorded at
// the version raised to.
func TestTrickplayRecipe_HoldsEachRaiseToTheFilesItConcerns(t *testing.T) {
	t.Parallel()
	var fixtures []raisestest.Fixture
	for _, fixture := range sheetFixtures() {
		for _, frames := range []struct {
			what string
			way  decoding
		}{{"its keyframes alone", keyframesAlone}, {"every frame", everyFrame}} {
			fixtures = append(fixtures, raisestest.Fixture{
				Name: fixture.name + ", " + frames.what, Facts: []raises.Facts{fixture.facts},
				Hash: raisestest.HashOf(fixture.arguments(frames.way)),
			})
		}
	}
	raisestest.HoldToTheirWord(t, raises.Set{}, raises.TrickplayRecipe, sheetArgumentsByFixture, fixtures)
}
