// SPDX-License-Identifier: AGPL-3.0-or-later

//go:build integration

package chunks_test

import (
	"log/slog"
	"math"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/node/chunks"
	"github.com/kstenerud/orpheum/internal/node/confine"
	"github.com/kstenerud/orpheum/internal/node/encode"
	"github.com/kstenerud/orpheum/internal/node/execx"
	"github.com/kstenerud/orpheum/internal/node/prepared"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// pictureEndSeconds is where filmWhosePictureEndsEarly's picture ends, its sound lasting to 12 s.
const pictureEndSeconds = 7.3

// filmWhosePictureEndsEarly is a 12 s film whose picture ends at pictureEndSeconds, a keyframe every
// 2 s: its last chunk, cut on its keyframes, runs from 6 s to the sound's end.
func filmWhosePictureEndsEarly(t *testing.T) string {
	t.Helper()
	path := filepath.Join(t.TempDir(), "clip.mp4")
	testutil.GenerateMedia(t, path,
		"-f", "lavfi",
		"-i", "testsrc2=size=160x120:rate=24:duration="+strconv.FormatFloat(pictureEndSeconds, 'f', 1, 64),
		"-f", "lavfi", "-i", "sine=f=1000:r=44100:d=12",
		"-map", "0:v", "-map", "1:a", "-c:v", "libx264", "-preset", "fast", "-bf", "0", "-g", "48",
		"-keyint_min", "48", "-sc_threshold", "0", "-c:a", "aac", "-ac", "2")
	return path
}

// streamEndSeconds is where the first stream of the file at path ends: the latest of its packets'
// shown times plus their lengths, the end a player's buffer of it reaches.
func streamEndSeconds(t *testing.T, runner *execx.Runner, path string) float64 {
	t.Helper()
	listed, err := runner.Run(t.Context(), execx.FFprobe, confine.Access{}, []string{
		"-v", "error", "-select_streams", "0", "-show_entries", "packet=pts_time,duration_time", "-of", "csv=p=0",
		"file:" + path,
	}, 16<<20)
	if err != nil {
		t.Fatal(err)
	}
	end := 0.0
	for line := range strings.Lines(string(listed)) {
		shown, length, _ := strings.Cut(strings.TrimSpace(line), ",")
		at, atErr := strconv.ParseFloat(shown, 64)
		lasts, lastsErr := strconv.ParseFloat(length, 64)
		if atErr == nil && lastsErr == nil {
			end = max(end, at+lasts)
		}
	}
	return end
}

// lastChunkJoined is the store's init and its chunk last, a file a player plays as that chunk.
func lastChunkJoined(t *testing.T, storePath string, last int) string {
	t.Helper()
	contents, err := os.ReadFile(filepath.Join(storePath, chunks.InitName))
	if err != nil {
		t.Fatal(err)
	}
	chunk, err := os.ReadFile(filepath.Join(storePath, chunks.ChunkName(last)))
	if err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(t.TempDir(), "film.mp4")
	//nolint:gosec // the test's own temporary file
	if err := os.WriteFile(path, append(contents, chunk...), 0o600); err != nil {
		t.Fatal(err)
	}
	return path
}

// A picture that ends before its film's sound does holds its last picture to the film's end, copied
// or encoded, made in one run or by a run of the last chunk alone: its last chunk ends where the
// chunk does, not 4.7 s short of it, where a player, playing only where every track is buffered,
// stood still (D578; file 18306).
func TestMake_APictureThatEndsBeforeItsFilmHoldsItsLastPictureToTheFilmsEnd(t *testing.T) {
	t.Parallel()
	runner, err := execx.NewRunner(testutil.FFmpegDirectory(t))
	if err != nil {
		t.Fatal(err)
	}
	source := filmWhosePictureEndsEarly(t)
	var grid []int64
	for _, shown := range sourceTimes(t, runner, source, "v:0", true) {
		grid = append(grid, int64(math.Round(shown*1000)))
	}
	if len(grid) != 4 {
		t.Fatalf("the picture's keyframes are at %v ms; want four, 2 s apart", grid)
	}
	grid = append(grid, 12_000)
	offset := float64(chunks.TimelineOffsetMs) / 1000
	for _, stream := range []nodeproto.ChunkStream{
		{Kind: nodeproto.StreamPicture},
		{Kind: nodeproto.StreamQuality, BitRateKbps: 300, Height: 96},
	} {
		for _, first := range []int{0, 3} {
			directory := t.TempDir()
			shelf := prepared.New(directory, prepared.Budget{MaxBytes: 1 << 30, DiskUsedLimitPercent: 100},
				clocktest.NewFake(time.Date(2026, 11, 28, 12, 0, 0, 0, time.UTC)), slog.New(slog.DiscardHandler))
			maker := chunks.NewMaker(runner, shelf, directory, encode.Software(), nil, slog.New(slog.DiscardHandler))
			storeDir := "1/chunks-picture/0123456789abcdef"
			command := nodeproto.MakeChunks{
				Stream: stream, StoreDir: storeDir, VideoStreamIndex: 0, VideoCodec: "h264",
				FirstChunk: first, BoundsMs: grid[first:],
			}
			if first > 0 && stream.Kind == nodeproto.StreamPicture {
				command.LeadInMs, command.IsLedIn = grid[first-1], true
			}
			last, _, err := maker.Make(t.Context(), execx.Film{Path: source}, command, nil)
			if err != nil || last != 3 {
				t.Fatalf("the %s run from chunk %d made through %d, %v; want chunk 3", stream.Kind, first, last, err)
			}
			made := lastChunkJoined(t, filepath.Join(directory, storeDir), 3)
			if end := streamEndSeconds(t, runner, made) - offset; math.Abs(end-12) > 0.05 {
				t.Errorf("the %s run from chunk %d ends at %.3f s in the film; "+
					"want its end, 12 s, its last picture held from %.1f s",
					stream.Kind, first, end, pictureEndSeconds)
			}
		}
	}
}

// holeFrom and holeTo are where filmWithAHoleInItsPicture has no picture: from 3.3 s to its keyframe
// at 4 s, a chunk's bound.
const holeFrom, holeTo = 3.3, 4.0

// filmWithAHoleInItsPicture is an 8 s film, a keyframe every 2 s, whose picture has no frame from
// holeFrom to the keyframe at holeTo, its sound whole: a picture of the kind file 14660 has. Matroska
// lasts each picture its track's frame length, as RealMedia does; MP4 lasts the one before the hole to
// the keyframe after it, and holds it so itself.
func filmWithAHoleInItsPicture(t *testing.T) string {
	t.Helper()
	path := filepath.Join(t.TempDir(), "clip.mkv")
	testutil.GenerateMedia(t, path,
		"-f", "lavfi", "-i", "testsrc2=size=160x120:rate=24:duration=8",
		"-f", "lavfi", "-i", "sine=f=1000:r=44100:d=8",
		"-map", "0:v", "-map", "1:a",
		"-vf", "select=not(between(t\\,"+strconv.FormatFloat(holeFrom, 'f', 1, 64)+"\\,3.99))",
		"-fps_mode:v", "passthrough", "-c:v", "libx264", "-preset", "fast", "-bf", "0",
		"-force_key_frames", "expr:gte(t,n_forced*2)", "-g", "1000", "-sc_threshold", "0",
		"-c:a", "aac", "-ac", "2")
	return path
}

// A hole in a picture that ends at a chunk's bound is the picture before it held over the hole, copied
// or encoded, made in one run or by a run from the chunk with the hole: the chunk before the bound ends
// at it, where FFmpeg's cut, right, had listed it 0.7 s short, the run refused as cut elsewhere, and
// the chunk given up on (file 14660 on production, 2026-12-31).
func TestMake_AHoleInAPictureBeforeAChunksBoundIsThePictureBeforeItHeld(t *testing.T) {
	t.Parallel()
	runner, err := execx.NewRunner(testutil.FFmpegDirectory(t))
	if err != nil {
		t.Fatal(err)
	}
	source := filmWithAHoleInItsPicture(t)
	var grid []int64
	for _, shown := range sourceTimes(t, runner, source, "v:0", true) {
		grid = append(grid, int64(math.Round(shown*1000)))
	}
	if len(grid) != 4 || grid[2] != int64(holeTo*1000) {
		t.Fatalf("the picture's keyframes are at %v ms; want four, 2 s apart", grid)
	}
	grid = append(grid, 8_000)
	offset := float64(chunks.TimelineOffsetMs) / 1000
	for _, stream := range []nodeproto.ChunkStream{
		{Kind: nodeproto.StreamPicture},
		{Kind: nodeproto.StreamQuality, BitRateKbps: 300, Height: 96},
	} {
		for _, first := range []int{0, 1} {
			directory := t.TempDir()
			shelf := prepared.New(directory, prepared.Budget{MaxBytes: 1 << 30, DiskUsedLimitPercent: 100},
				clocktest.NewFake(time.Date(2026, 12, 31, 12, 0, 0, 0, time.UTC)), slog.New(slog.DiscardHandler))
			maker := chunks.NewMaker(runner, shelf, directory, encode.Software(), nil, slog.New(slog.DiscardHandler))
			storeDir := "1/chunks-picture/0123456789abcdef"
			command := nodeproto.MakeChunks{
				Stream: stream, StoreDir: storeDir, VideoStreamIndex: 0, VideoCodec: "h264",
				FirstChunk: first, BoundsMs: grid[first:],
			}
			if first > 0 && stream.Kind == nodeproto.StreamPicture {
				command.LeadInMs, command.IsLedIn = grid[first-1], true
			}
			last, _, err := maker.Make(t.Context(), execx.Film{Path: source}, command, nil)
			if err != nil || last != 3 {
				t.Fatalf("the %s run from chunk %d made through %d, %v; want chunk 3", stream.Kind, first, last, err)
			}
			made := lastChunkJoined(t, filepath.Join(directory, storeDir), 1)
			if end := streamEndSeconds(t, runner, made) - offset; math.Abs(end-holeTo) > 0.05 {
				t.Errorf("the %s run from chunk %d has chunk 1 end at %.3f s in the film; "+
					"want its bound, %.1f s, its picture at %.1f s held over the hole",
					stream.Kind, first, end, holeTo, holeFrom)
			}
		}
	}
}
