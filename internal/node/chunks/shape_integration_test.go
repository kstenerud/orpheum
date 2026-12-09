// SPDX-License-Identifier: AGPL-3.0-or-later

//go:build integration

package chunks_test

import (
	"log/slog"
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
	"github.com/kstenerud/orpheum/internal/node/probe"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// shownSize is the first picture's size in the file at path as it is shown: its stored width, each
// pixel widened or narrowed to its sample aspect ratio, rounded, and its height.
func shownSize(t *testing.T, runner *execx.Runner, path string) (width, height int) {
	t.Helper()
	listed, err := runner.Run(t.Context(), execx.FFprobe, confine.Access{}, []string{
		"-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height,sample_aspect_ratio",
		"-of", "csv=p=0", "file:" + path,
	}, 1<<20)
	if err != nil {
		t.Fatal(err)
	}
	fields := strings.Split(strings.TrimSpace(string(listed)), ",")
	if len(fields) != 3 {
		t.Fatalf("ffprobe said %q of %s; want its width, height and sample aspect ratio", listed, path)
	}
	stored, widthErr := strconv.Atoi(fields[0])
	height, heightErr := strconv.Atoi(fields[1])
	if widthErr != nil || heightErr != nil {
		t.Fatalf("ffprobe said %q of %s", listed, path)
	}
	across, down, isRatio := strings.Cut(fields[2], ":")
	pixelWidth, acrossErr := strconv.Atoi(across)
	pixelHeight, downErr := strconv.Atoi(down)
	if !isRatio || acrossErr != nil || downErr != nil || pixelWidth <= 0 || pixelHeight <= 0 {
		return stored, height
	}
	return (stored*pixelWidth + pixelHeight/2) / pixelHeight, height
}

// A film whose pixels are not square, a PAL DVD's 720×576 at 16:9, is probed with its pixels' shape,
// and each chunk made of it, copied or scaled to a quality's height, is shown at the size the
// playback's answer states, its pixels made square: the copied picture 1024×576, a quality of 360
// lines 640×360, stored 450 wide (D579).
func TestMake_AFilmOfPixelsNotSquareIsShownAtTheSizeItsAnswerStates(t *testing.T) {
	t.Parallel()
	runner, err := execx.NewRunner(testutil.FFmpegDirectory(t))
	if err != nil {
		t.Fatal(err)
	}
	source := filepath.Join(t.TempDir(), "clip.mp4")
	testutil.GenerateMedia(t, source,
		"-f", "lavfi", "-i", "testsrc2=size=720x576:rate=25:duration=4",
		"-vf", "setsar=64/45", "-c:v", "libx264", "-preset", "ultrafast", "-bf", "0", "-g", "50",
		"-keyint_min", "50", "-sc_threshold", "0")
	record, err := probe.NewProber(runner, time.Minute).Probe(t.Context(), execx.Film{Path: source})
	if err != nil {
		t.Fatal(err)
	}
	video := record.Streams[0].Video
	if video.SampleAspectWidth != 64 || video.SampleAspectHeight != 45 {
		t.Fatalf("the probe read its pixels as %d:%d, want 64:45", video.SampleAspectWidth, video.SampleAspectHeight)
	}
	for _, each := range []struct {
		stream              nodeproto.ChunkStream
		stateWidth, stateAt int
	}{
		{nodeproto.ChunkStream{Kind: nodeproto.StreamPicture}, video.DisplayWidth(), video.Height},
		{
			nodeproto.ChunkStream{Kind: nodeproto.StreamQuality, BitRateKbps: 400, Height: 360},
			video.DisplayWidthAt(360), 360,
		},
	} {
		directory := t.TempDir()
		shelf := prepared.New(directory, prepared.Budget{MaxBytes: 1 << 30, DiskUsedLimitPercent: 100},
			clocktest.NewFake(time.Date(2026, 11, 28, 12, 0, 0, 0, time.UTC)), slog.New(slog.DiscardHandler))
		maker := chunks.NewMaker(runner, shelf, directory, encode.Software(), nil, slog.New(slog.DiscardHandler))
		storeDir := "1/chunks-shape/0123456789abcdef"
		command := nodeproto.MakeChunks{
			Stream: each.stream, StoreDir: storeDir, VideoStreamIndex: 0, VideoCodec: "h264",
			BoundsMs: []int64{0, 2000, 4000},
		}
		if _, _, err := maker.Make(t.Context(), execx.Film{Path: source}, command, nil); err != nil {
			t.Fatalf("the %s run: %v", each.stream.Kind, err)
		}
		made := lastChunkJoined(t, filepath.Join(directory, storeDir), 0)
		width, height := shownSize(t, runner, made)
		if width != each.stateWidth || height != each.stateAt {
			t.Errorf("the %s chunk is shown %d×%d; its answer states %d×%d", each.stream.Kind, width, height,
				each.stateWidth, each.stateAt)
		}
	}
	if video.DisplayWidth() != 1024 || video.DisplayWidthAt(360) != 640 {
		t.Errorf("its answer states %d×576 and %d×360, want 1024 and 640",
			video.DisplayWidth(), video.DisplayWidthAt(360))
	}
}
