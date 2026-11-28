// SPDX-License-Identifier: AGPL-3.0-or-later

package trickplay

import (
	"crypto/sha256"
	"encoding/hex"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/internal/node/execx"
	"github.com/kstenerud/orpheum/internal/nodeproto"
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

// hashOfArguments is the hash of the arguments of a fixed set of commands, decoding frames.
func hashOfArguments(frames decoding) string {
	var lines []string
	for _, run := range []struct {
		command nodeproto.MakeTrickplay
		first   int
	}{
		{nodeproto.MakeTrickplay{
			IntervalMs: 10000, PictureWidth: 320, SheetColumns: 10, SheetRows: 10, WebPQuality: 60,
		}, 0},
		{nodeproto.MakeTrickplay{
			VideoStreamIndex: 2, IntervalMs: 2500, PictureWidth: 240, SheetColumns: 5, SheetRows: 4, WebPQuality: 75,
		}, 3},
	} {
		arguments := makeArguments(execx.Film{Path: "/films/a.mkv"}.Input(), run.command, run.first, frames)
		lines = append(lines, strings.Join(arguments, "\x00"))
	}
	sum := sha256.Sum256([]byte(strings.Join(lines, "\n")))
	return hex.EncodeToString(sum[:])
}
