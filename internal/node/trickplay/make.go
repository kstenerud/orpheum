// SPDX-License-Identifier: AGPL-3.0-or-later

package trickplay

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"strconv"
	"time"

	"github.com/kstenerud/orpheum/internal/node/confine"
	"github.com/kstenerud/orpheum/internal/node/execx"
	"github.com/kstenerud/orpheum/internal/nodeproto"
)

// Runner runs FFmpeg watched, as *execx.Runner does.
type Runner interface {
	RunWatched(ctx context.Context, run execx.WatchedRun) (execx.Ran, error)
}

// makeStartGrace is how long a run may take to open the video before its first sheet's time
// starts: opening it on a network mount, and on a resume seeking into it.
const makeStartGrace = 2 * time.Minute

// makeStallWindow is the least a run's position may stand still: a sheet waiting to be taken by the
// core holds FFmpeg on its pipe, and three minutes outlasts an NFS client's retries, as a
// read-through's window does.
const makeStallWindow = 3 * time.Minute

// sheetWindow is how long a run's position may stand still: it moves once a sheet, FFmpeg reporting
// nothing between (nor anything before the first), so a sheet may take as long as its stretch of the
// film plays, and no less than makeStallWindow. Slower than that is a stall. Three minutes for every
// sheet stopped each VP9 film as stalled while it worked: FFmpeg's VP9 decoder decodes every frame
// whatever it is told to skip, at about 24 times playing speed for a 1440×1080 one on an idle
// production node, and slower than a sheet in three minutes beside other work (file 2542 and four
// more, 2026-11-28).
func sheetWindow(command nodeproto.MakeTrickplay) time.Duration {
	stretch := time.Duration(command.IntervalMs) * time.Millisecond *
		time.Duration(command.SheetColumns*command.SheetRows)
	return max(makeStallWindow, stretch)
}

// Maker makes a video's trickplay sheets with the bundled FFmpeg.
type Maker struct {
	runner                    Runner
	slowestReadBytesPerSecond int64
}

// NewMaker is a Maker running FFmpeg by runner, its deadline a whole read of the video at
// slowestReadBytesPerSecond, as a read-through's is.
func NewMaker(runner Runner, slowestReadBytesPerSecond int64) *Maker {
	return &Maker{runner: runner, slowestReadBytesPerSecond: slowestReadBytesPerSecond}
}

// SheetMade takes a finished sheet: its index and its WebP. An error stops the run, and Make returns
// it.
type SheetMade func(index int, webp []byte) error

// Make makes the sheets of film the command asks for, from the first sheet not already made to the
// video's end, giving each to sheetMade as FFmpeg finishes it, in order, and none of those already
// made (trickplay.md §3). It is one FFmpeg run, sought only to resume, in the idle scheduling class,
// decoding keyframes alone; a film FFmpeg fails so is made again from the first sheet not given,
// decoding every frame (everyFrame), as is one it makes no picture of; one it makes none of either
// way fails as ErrNoPicture. A film of a kind known to fail by its keyframes (firstDecoding) is made
// decoding every frame from the first, and not run again. A run of FFmpeg that fails is an *execx.RunError, a stall an
// *execx.StalledError.
func (maker *Maker) Make(
	ctx context.Context, film execx.Film, command nodeproto.MakeTrickplay, sheetMade SheetMade,
) error {
	if err := check(command); err != nil {
		return err
	}
	first := firstDecoding(command)
	next, err := maker.run(ctx, film, command, sheetMade, firstNotMade(command.SheetsMade), first)
	var failed *execx.RunError
	if first == keyframesAlone && (errors.As(err, &failed) || (err == nil && next == 0)) {
		next, err = maker.run(ctx, film, command, sheetMade, next, everyFrame)
	}
	if err == nil && next == 0 {
		return ErrNoPicture
	}
	return err
}

// ErrNoPicture is the failure of a video FFmpeg ran through without making one picture of it,
// decoding its keyframes alone and then every frame, or every frame alone for a kind known to fail
// by its keyframes.
var ErrNoPicture = errors.New("make the trickplay sheets: FFmpeg made no picture of the video")

// decoding is which of a video's frames a run decodes.
type decoding int

const (
	// A run by keyframesAlone decodes the keyframes and skips the rest: a picture is the keyframe
	// at or before its mark.
	keyframesAlone decoding = iota
	// A run by everyFrame decodes the whole video, passing over each frame that fails, for the film
	// FFmpeg cannot make by its keyframes alone: a picture is the frame at its mark. Production's
	// file 15103, an RV40 film none of whose frames after the first FFmpeg's decoder takes for a
	// keyframe, failed every frame so (each "a B-frame without reference data") and was made whole
	// in 103 s this way (2026-11-28).
	everyFrame
)

// firstDecoding is how a film's first run decodes: every frame for a kind of picture, its codec in
// its container as the probe names them, that FFmpeg is known to fail decoding keyframes alone, whose
// keyframe run would only fail before the second; keyframes alone otherwise, a failure then run again
// decoding every frame (D576, the owner, 2026-11-28). The one kind known is RV40 in RealMedia, whose
// decoder fails every packet it is given so (production's file 15103, 2026-11-28; idiosyncrasies.md,
// "FFmpeg's `-skip_frame nokey`"). VP9 is not one: its decoder ignores the skip and decodes every
// frame, making the same pictures either way.
func firstDecoding(command nodeproto.MakeTrickplay) decoding {
	if command.VideoCodec == "rv40" && slices.Contains(command.FormatNames, "rm") {
		return everyFrame
	}
	return keyframesAlone
}

// run is one FFmpeg run from sheet first, and answers the first sheet it did not give.
func (maker *Maker) run(
	ctx context.Context, film execx.Film, command nodeproto.MakeTrickplay, sheetMade SheetMade, first int,
	frames decoding,
) (int, error) {
	runCtx, stop := context.WithCancelCause(ctx)
	defer stop(nil)
	sheets := &sheetSplitter{next: first, stop: stop, made: func(index int, webp []byte) error {
		if slices.Contains(command.SheetsMade, index) {
			return nil
		}
		return sheetMade(index, webp)
	}}
	_, err := maker.runner.RunWatched(runCtx, execx.WatchedRun{
		Access:    confine.Access{Read: film.Readable()},
		Arguments: makeArguments(film.Input(), command, first, frames),
		StdoutTo:  sheets,
		Watch: execx.Watch{
			StartGrace: makeStartGrace + sheetWindow(command), StallWindow: sheetWindow(command),
			Deadline: film.ReadingDeadline(maker.slowestReadBytesPerSecond),
		},
		Film:   film.Stream,
		IsIdle: true,
	})
	// A sheet the splitter or its taker refused stopped the run, which says only that it was
	// cancelled: the refusal is the answer.
	if cause := context.Cause(runCtx); ctx.Err() == nil && cause != nil && !errors.Is(cause, context.Canceled) {
		return sheets.next, cause
	}
	if err != nil {
		return sheets.next, fmt.Errorf("make the trickplay sheets: %w", err)
	}
	return sheets.next, sheets.finish()
}

// check refuses sizes no sheet can be made of.
func check(command nodeproto.MakeTrickplay) error {
	if command.IntervalMs <= 0 || command.PictureWidth <= 0 || command.SheetColumns <= 0 ||
		command.SheetRows <= 0 || command.WebPQuality < 0 || command.WebPQuality > 100 {
		return fmt.Errorf("trickplay of %d ms, %d px, %d×%d sheets at quality %d cannot be made",
			command.IntervalMs, command.PictureWidth, command.SheetColumns, command.SheetRows, command.WebPQuality)
	}
	return nil
}

// firstNotMade is the lowest sheet index not among made.
func firstNotMade(made []int) int {
	first := 0
	for slices.Contains(made, first) {
		first++
	}
	return first
}

// squarePixels makes a picture of non-square pixels square at its height, as a frame still does.
const squarePixels = "scale='trunc(iw*sar/2)*2':ih,setsar=1"

// makeArguments are the FFmpeg arguments of a run from sheet first. Only keyframes are decoded, and
// fps, its marks from the video's start (start_time=0) and rounding up, takes at each mark the last
// keyframe at or before it. A resume seeks to its first mark without decoding there
// (-noaccurate_seek), to the keyframe at or before it, and its times start there less the mark, so
// fps counts its marks from the mark and picks the same keyframes a run from the start would. The
// tile filter lays them in sheets, flushing the last, short one at the end, and each sheet is a WebP of its own
// on stdout. A run of every frame takes at each mark the frame there, and counts no frame the decoder
// fails against the film (-max_error_rate 1): one none of whose frames decodes gives no sheet.
func makeArguments(input []string, command nodeproto.MakeTrickplay, first int, frames decoding) []string {
	arguments := []string{"-v", "error", "-skip_frame", "nokey"}
	if frames == everyFrame {
		arguments = []string{"-v", "error", "-max_error_rate", "1"}
	}
	interval := time.Duration(command.IntervalMs) * time.Millisecond
	if from := time.Duration(first*command.SheetColumns*command.SheetRows) * interval; from > 0 {
		arguments = append(arguments, "-ss", strconv.FormatFloat(from.Seconds(), 'f', 3, 64), "-noaccurate_seek")
	}
	filters := squarePixels +
		",fps=1/" + strconv.FormatFloat(interval.Seconds(), 'f', 3, 64) + ":start_time=0:round=up" +
		",scale=" + strconv.Itoa(command.PictureWidth) + ":-2" +
		",tile=" + strconv.Itoa(command.SheetColumns) + "x" + strconv.Itoa(command.SheetRows)
	arguments = append(arguments, input...)
	return append(arguments,
		"-map", "0:"+strconv.Itoa(command.VideoStreamIndex), "-an", "-sn", "-dn",
		"-vf", filters,
		"-map_metadata", "-1", "-map_chapters", "-1",
		"-c:v", "libwebp", "-lossless", "0", "-quality", strconv.Itoa(command.WebPQuality),
		"-f", "image2pipe", "-flush_packets", "1", "pipe:1")
}
