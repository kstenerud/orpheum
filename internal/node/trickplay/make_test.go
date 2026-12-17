// SPDX-License-Identifier: AGPL-3.0-or-later

package trickplay

import (
	"context"
	"encoding/binary"
	"errors"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/node/execx"
	"github.com/kstenerud/orpheum/internal/nodeproto"
)

// webpOf is a WebP-shaped file of body, of an even length as a RIFF chunk is: its header and body.
func webpOf(body string) []byte {
	size := uint32(4 + len(body)) //nolint:gosec // short
	file := append([]byte("RIFF"), binary.LittleEndian.AppendUint32(nil, size)...)
	return append(append(file, "WEBP"...), body...)
}

// fakeRunner writes its output to a run's stdout in the pieces given, and records the run. Its runs
// after the first are again's, when it has one.
type fakeRunner struct {
	pieces [][]byte
	ran    execx.WatchedRun
	err    error
	again  *fakeRunner
	runs   int
}

func (fake *fakeRunner) RunWatched(ctx context.Context, run execx.WatchedRun) (execx.Ran, error) {
	fake.runs++
	if fake.runs > 1 && fake.again != nil {
		return fake.again.RunWatched(ctx, run)
	}
	fake.ran = run
	for _, piece := range fake.pieces {
		if _, err := run.StdoutTo.Write(piece); err != nil {
			return execx.Ran{}, errors.Join(err, ctx.Err())
		}
	}
	return execx.Ran{}, fake.err
}

func testCommand() nodeproto.MakeTrickplay {
	return nodeproto.MakeTrickplay{
		IntervalMs: 10000, PictureWidth: 320, SheetColumns: 10, SheetRows: 10, WebPQuality: 60,
	}
}

// trickplay.md §3: the sheets are cut from FFmpeg's output however it comes, each given with its
// index, from the first not made, in order, those already made not given again.
func TestMake_GivesEachSheetAsItIsCutFromTheOutputAndNoneAlreadyMade(t *testing.T) {
	t.Parallel()
	sheets := [][]byte{webpOf("twos"), webpOf("three!"), webpOf("four")}
	output := slices.Concat(sheets...)
	// Cut mid-header and mid-body.
	fake := &fakeRunner{pieces: [][]byte{output[:5], output[5:20], output[20:]}}
	command := testCommand()
	command.SheetsMade = []int{0, 1, 3}
	var given []int
	err := NewMaker(fake, 1<<20).Make(t.Context(), execx.Film{Path: "/films/a.mkv"}, command,
		func(index int, webp []byte) error {
			given = append(given, index)
			if want := sheets[index-2]; !slices.Equal(webp, want) {
				t.Errorf("sheet %d is %q; want %q", index, webp, want)
			}
			return nil
		})
	if err != nil {
		t.Fatal(err)
	}
	if !slices.Equal(given, []int{2, 4}) {
		t.Errorf("gave sheets %v; want 2 and 4, from the first not made, not 3, made already", given)
	}
	if !slices.Contains(fake.ran.Arguments, "-ss") || !fake.ran.IsIdle {
		t.Errorf("ran %+v; want a run sought to sheet 2, idle", fake.ran)
	}
}

// trickplay.md §3: a run from the start does not seek, and its run is idle.
func TestMake_ARunFromTheStartSeeksNowhereAndIsIdle(t *testing.T) {
	t.Parallel()
	fake := &fakeRunner{pieces: [][]byte{webpOf("ones")}}
	if err := NewMaker(fake, 1<<20).Make(t.Context(), execx.Film{Path: "/films/a.mkv"}, testCommand(),
		func(int, []byte) error { return nil }); err != nil {
		t.Fatal(err)
	}
	if slices.Contains(fake.ran.Arguments, "-ss") || !fake.ran.IsIdle {
		t.Errorf("ran %+v; want an idle run from the start", fake.ran)
	}
}

// A sheet may take as long as its stretch of the film plays before the run is a stalled one, the
// first after the video's opening: FFmpeg reports nothing between sheets, and a decoder that decodes
// every frame takes minutes over one (production's VP9 files, 2026-11-28).
func TestMake_ASheetMayTakeAsLongAsItsStretchOfTheFilmPlays(t *testing.T) {
	t.Parallel()
	fake := &fakeRunner{pieces: [][]byte{webpOf("ones")}}
	if err := NewMaker(fake, 1<<20).Make(t.Context(), execx.Film{Path: "/films/a.mkv"}, testCommand(),
		func(int, []byte) error { return nil }); err != nil {
		t.Fatal(err)
	}
	// testCommand's sheet is 10 × 10 pictures 10 s apart.
	const stretch = 1000 * time.Second
	if watch := fake.ran.Watch; watch.StallWindow != stretch || watch.StartGrace <= stretch {
		t.Errorf("the run may stand still %v, and %v at its start; want a sheet's %v, and more at its start",
			watch.StallWindow, watch.StartGrace, stretch)
	}
	short := testCommand()
	short.IntervalMs = 1000
	if err := NewMaker(fake, 1<<20).Make(t.Context(), execx.Film{Path: "/films/a.mkv"}, short,
		func(int, []byte) error { return nil }); err != nil {
		t.Fatal(err)
	}
	if watch := fake.ran.Watch; watch.StallWindow != makeStallWindow {
		t.Errorf("a run of 100 s sheets may stand still %v; want no less than %v", watch.StallWindow, makeStallWindow)
	}
}

// A film FFmpeg fails decoding its keyframes alone is made again from the first sheet not given,
// decoding every frame and passing over each that fails (production's file 15103, 2026-11-28).
func TestMake_AFilmFFmpegFailsByItsKeyframesIsMadeAgainDecodingEveryFrame(t *testing.T) {
	t.Parallel()
	again := &fakeRunner{pieces: [][]byte{webpOf("twos"), webpOf("three!")}}
	fake := &fakeRunner{
		pieces: [][]byte{webpOf("ones")},
		err:    &execx.RunError{Tool: execx.FFmpeg, ExitStatus: 69, Err: errors.New("exit status 69")},
		again:  again,
	}
	var given []int
	err := NewMaker(fake, 1<<20).Make(t.Context(), execx.Film{Path: "/films/a.mkv"}, testCommand(),
		func(index int, _ []byte) error {
			given = append(given, index)
			return nil
		})
	if err != nil || !slices.Equal(given, []int{0, 1, 2}) {
		t.Fatalf("gave sheets %v (%v); want 0 of the first run, then 1 and 2 of a second", given, err)
	}
	first, second := fake.ran.Arguments, again.ran.Arguments
	if !slices.Contains(first, "-skip_frame") || slices.Contains(first, "-max_error_rate") {
		t.Errorf("first ran %v; want its keyframes alone decoded", first)
	}
	if slices.Contains(second, "-skip_frame") || !slices.Contains(second, "-max_error_rate") ||
		!slices.Contains(second, "-ss") || !again.ran.IsIdle {
		t.Errorf("then ran %v; want every frame decoded, a failed one passed over, sought to sheet 1, idle", second)
	}
}

// D741 §1: a run asks to leave the idle class once its film is played, and one stopped running idle
// for that is resumed from the first sheet not given, decoding as it did, so that a played film's
// pictures are not made at the background's pace.
func TestMake_ARunStoppedForAPlayIsResumedFromTheFirstSheetNotGiven(t *testing.T) {
	t.Parallel()
	again := &fakeRunner{pieces: [][]byte{webpOf("twos"), webpOf("three!")}}
	fake := &fakeRunner{pieces: [][]byte{webpOf("ones")}, err: execx.ErrPlayed, again: again}
	var given []int
	err := NewMaker(fake, 1<<20).Make(t.Context(), execx.Film{Path: "/films/a.mkv"}, testCommand(),
		func(index int, _ []byte) error {
			given = append(given, index)
			return nil
		})
	if err != nil || !slices.Equal(given, []int{0, 1, 2}) {
		t.Fatalf("gave sheets %v (%v); want 0 of the stopped run, then 1 and 2 of its resumption", given, err)
	}
	if !fake.ran.LeavesIdleWhenPlayed || !again.ran.LeavesIdleWhenPlayed {
		t.Errorf("ran %+v, then %+v; want each to leave the idle class when played", fake.ran, again.ran)
	}
	if second := again.ran.Arguments; !slices.Contains(second, "-skip_frame") || !slices.Contains(second, "-ss") {
		t.Errorf("then ran %v; want its keyframes alone decoded still, sought to sheet 1", second)
	}
}

// A film FFmpeg makes no picture of by its keyframes is made again decoding every frame, and one it
// makes none of so either fails: no run of nothing is a film's pictures made.
func TestMake_AFilmNoPictureIsMadeOfIsTriedDecodingEveryFrameAndThenFails(t *testing.T) {
	t.Parallel()
	again := &fakeRunner{pieces: [][]byte{webpOf("ones")}}
	fake := &fakeRunner{again: again}
	var given []int
	err := NewMaker(fake, 1<<20).Make(t.Context(), execx.Film{Path: "/films/a.mkv"}, testCommand(),
		func(index int, _ []byte) error {
			given = append(given, index)
			return nil
		})
	if err != nil || !slices.Equal(given, []int{0}) || slices.Contains(again.ran.Arguments, "-skip_frame") {
		t.Errorf("gave sheets %v (%v) of a run of %v; want sheet 0 of a second run, of every frame", given, err,
			again.ran.Arguments)
	}
	neither := &fakeRunner{}
	err = NewMaker(neither, 1<<20).Make(t.Context(), execx.Film{Path: "/films/a.mkv"}, testCommand(),
		func(int, []byte) error { return nil })
	if !errors.Is(err, ErrNoPicture) || neither.runs != 2 {
		t.Errorf("a film no picture is made of ended %v after %d runs; want ErrNoPicture after 2", err, neither.runs)
	}
}

// A run that stalled, or whose sheet was refused, is not made again decoding every frame: neither is
// FFmpeg's word on the film.
func TestMake_AStalledRunAndARefusedSheetAreNotRunAgain(t *testing.T) {
	t.Parallel()
	refused := errors.New("refused")
	for _, check := range []struct {
		what  string
		fake  *fakeRunner
		taker SheetMade
	}{
		{
			"a stall", &fakeRunner{pieces: [][]byte{webpOf("ones")}, err: &execx.StalledError{Tool: execx.FFmpeg}},
			func(int, []byte) error { return nil },
		},
		{"a sheet refused", &fakeRunner{pieces: [][]byte{webpOf("ones")}}, func(int, []byte) error { return refused }},
	} {
		err := NewMaker(check.fake, 1<<20).Make(t.Context(), execx.Film{Path: "/films/a.mkv"}, testCommand(),
			check.taker)
		if err == nil || check.fake.runs != 1 {
			t.Errorf("%s ended %v after %d runs; want its error after 1", check.what, err, check.fake.runs)
		}
	}
}

// A sheet its taker refuses ends the run, which answers the refusal, not a cancel; so does output
// that is not a WebP, and output that ends partway through one.
func TestMake_ASheetRefusedOrOutputThatIsNotWholeSheetsEndsTheRun(t *testing.T) {
	t.Parallel()
	refused := errors.New("the core is gone")
	for _, check := range []struct {
		what   string
		pieces [][]byte
		taker  SheetMade
		want   func(error) bool
	}{
		{
			"a refused sheet",
			[][]byte{webpOf("ones"), webpOf("twos")},
			func(int, []byte) error { return refused },
			func(err error) bool { return errors.Is(err, refused) && !errors.Is(err, context.Canceled) },
		},
		{
			"output not a WebP",
			[][]byte{[]byte("this is not a webp file")},
			func(int, []byte) error { return nil },
			func(err error) bool { return err != nil && !errors.Is(err, context.Canceled) },
		},
		{
			"output ended partway",
			[][]byte{webpOf("ones")[:14]},
			func(int, []byte) error { return nil },
			func(err error) bool { return err != nil },
		},
	} {
		fake := &fakeRunner{pieces: check.pieces}
		err := NewMaker(fake, 1<<20).Make(t.Context(), execx.Film{Path: "/films/a.mkv"}, testCommand(), check.taker)
		if !check.want(err) {
			t.Errorf("%s ended the run %v", check.what, err)
		}
	}
}

// Sizes no sheet can be made of are refused before FFmpeg runs.
func TestMake_RefusesSizesNoSheetCanBeMadeOf(t *testing.T) {
	t.Parallel()
	for _, change := range []func(*nodeproto.MakeTrickplay){
		func(command *nodeproto.MakeTrickplay) { command.IntervalMs = 0 },
		func(command *nodeproto.MakeTrickplay) { command.PictureWidth = 0 },
		func(command *nodeproto.MakeTrickplay) { command.SheetColumns = 0 },
		func(command *nodeproto.MakeTrickplay) { command.SheetRows = -1 },
		func(command *nodeproto.MakeTrickplay) { command.WebPQuality = 101 },
	} {
		command := testCommand()
		change(&command)
		fake := &fakeRunner{}
		err := NewMaker(fake, 1<<20).Make(t.Context(), execx.Film{Path: "/films/a.mkv"}, command,
			func(int, []byte) error { return nil })
		if err == nil || fake.ran.Arguments != nil {
			t.Errorf("%+v ran FFmpeg, ending %v; want it refused first", command, err)
		}
	}
}

// A run over a picture coded as interlaced fields deinterlaces each picture before anything else, by
// keyframes or every frame, so no sheet shows combing, and runs a progressive picture's arguments but
// for that; a progressive picture's are as before (D645; file 3133).
func TestMakeArguments_AnInterlacedPictureIsDeinterlacedFirst(t *testing.T) {
	t.Parallel()
	input := execx.Film{Path: "/media/film.mkv"}.Input()
	command := nodeproto.MakeTrickplay{IntervalMs: 10000, PictureWidth: 320, SheetColumns: 10, SheetRows: 10}
	for _, frames := range []decoding{keyframesAlone, everyFrame} {
		progressive := makeArguments(input, command, 1, frames)
		interlacedCommand := command
		interlacedCommand.IsPictureInterlaced = true
		interlaced := makeArguments(input, interlacedCommand, 1, frames)
		filters := slices.Index(progressive, "-vf") + 1
		if filters == 0 || len(interlaced) != len(progressive) {
			t.Fatalf("runs %q and %q; want both filtered, alike in length", progressive, interlaced)
		}
		if want := execx.Deinterlace + "," + progressive[filters]; interlaced[filters] != want ||
			strings.HasPrefix(progressive[filters], "bwdif") {
			t.Errorf("an interlaced picture is filtered with %q and a progressive one with %q; want %q and no "+
				"deinterlacing", interlaced[filters], progressive[filters], want)
		}
		interlaced[filters] = progressive[filters]
		if !slices.Equal(interlaced, progressive) {
			t.Errorf("an interlaced picture's run is %q; want a progressive one's %q but for its filters",
				interlaced, progressive)
		}
	}
}
