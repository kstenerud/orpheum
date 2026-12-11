// SPDX-License-Identifier: AGPL-3.0-or-later

//go:build integration

package probe

import (
	"math"
	"os"
	"path/filepath"
	"slices"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/node/execx"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// TestProbe_AFileThePinnedFFmpegMade generates a file with the pinned ffmpeg and probes it with
// the pinned ffprobe: the arguments are ones this ffprobe accepts, and its output parses.
func TestProbe_AFileThePinnedFFmpegMade(t *testing.T) {
	t.Parallel()
	runner, err := execx.NewRunner(testutil.FFmpegDirectory(t))
	if err != nil {
		t.Fatal(err)
	}
	film := filepath.Join(t.TempDir(), "film: a test (2020).mkv")
	testutil.GenerateMedia(t, film,
		"-f", "lavfi", "-i", "testsrc2=size=160x120:rate=25:duration=1",
		"-f", "lavfi", "-i", "sine=frequency=440:duration=1",
		"-c:v", "libx264", "-preset", "ultrafast", "-c:a", "aac", "-ac", "2",
		"-metadata:s:a:0", "language=ger", "-metadata:s:a:0", "title=Deutsch")

	record, err := NewProber(runner, time.Minute).Probe(t.Context(), execx.Film{Path: film})
	if err != nil {
		t.Fatal(err)
	}
	if !slices.Contains(record.Format.FormatNames, "matroska") || len(record.Streams) != 2 {
		t.Fatalf("record = %+v, want a Matroska file with two streams", record)
	}
	video, audio := record.Streams[0], record.Streams[1]
	if video.Codec != "h264" || video.Video.Width != 160 || video.Video.Height != 120 {
		t.Errorf("video = %+v", video)
	}
	if audio.Codec != "aac" || audio.ContainerLanguage != "ger" || audio.ContainerTitle != "Deutsch" ||
		audio.Audio.ChannelCount != 2 {
		t.Errorf("audio = %+v", audio)
	}
	if record.Format.DurationMs < 900 || record.Format.DurationMs > 1200 {
		t.Errorf("duration %d ms, want about a second", record.Format.DurationMs)
	}
}

// TestProbe_MarksAPictureWhoseBFramesCarryNoDisplayTimes probes, with the pinned ffprobe, clips made
// like file 5667: H.264 and HEVC with B-frames, then copied with each picture shown at its decode time.
// Those are marked for re-timing; the clips they were copied from, their B-frames timed, are not
// (design/plans/audio-switch-and-retiming-2026-11-01.md §2.4).
func TestProbe_MarksAPictureWhoseBFramesCarryNoDisplayTimes(t *testing.T) {
	t.Parallel()
	runner, err := execx.NewRunner(testutil.FFmpegDirectory(t))
	if err != nil {
		t.Fatal(err)
	}
	prober := NewProber(runner, time.Minute)
	for _, codec := range []string{"h264", "hevc"} {
		original := filepath.Join(t.TempDir(), "a "+codec+" film (2020).mp4")
		encoder := []string{"-c:v", "libx264", "-preset", "ultrafast", "-bf", "3"}
		if codec == "hevc" {
			encoder = []string{"-c:v", "libx265", "-tag:v", "hev1", "-x265-params", "bframes=3:log-level=error"}
		}
		testutil.GenerateMedia(t, original, append([]string{
			"-f", "lavfi", "-i", "testsrc2=size=160x120:rate=24:duration=4",
			"-f", "lavfi", "-i", "sine=frequency=440:duration=4", "-c:a", "aac",
		}, encoder...)...)
		flattened := filepath.Join(t.TempDir(), "a flattened "+codec+" film (2020).mp4")
		testutil.GenerateMedia(t, flattened, "-i", "file:"+original, "-map", "0", "-c", "copy",
			"-bsf:v", "setts=dts=DTS-STARTDTS:pts=DTS-STARTDTS")
		for path, want := range map[string]bool{original: false, flattened: true} {
			record, err := prober.Probe(t.Context(), execx.Film{Path: path})
			if err != nil {
				t.Fatal(err)
			}
			if len(record.Streams) != 2 || record.Streams[0].Codec != codec {
				t.Fatalf("%s: record = %+v, want its %s picture and its sound", filepath.Base(path), record, codec)
			}
			if got := record.Streams[0].Video.NeedsRetiming; got != want {
				t.Errorf("%s: the picture needs re-timing: %v, want %v", filepath.Base(path), got, want)
			}
		}
	}
}

// TestProbe_MarksASoundWhoseFirstPacketAloneLastsSeconds probes, with the pinned ffprobe, MP4 files of
// a 60-frame picture and a sound muxed five seconds late without an edit list, its first packet lasting
// the five seconds, as file 18306's lasts 31.9 s: their sound is marked with the stretch (D534 §1),
// judged by its own first packets, the file's first 200 the picture's but one. The sound muxed with the
// film is not.
func TestProbe_MarksASoundWhoseFirstPacketAloneLastsSeconds(t *testing.T) {
	t.Parallel()
	runner, err := execx.NewRunner(testutil.FFmpegDirectory(t))
	if err != nil {
		t.Fatal(err)
	}
	prober := NewProber(runner, time.Minute)
	sound := filepath.Join(t.TempDir(), "loud.m4a")
	testutil.GenerateMedia(t, sound, "-f", "lavfi", "-i", "sine=frequency=1000:sample_rate=44100:duration=7",
		"-c:a", "aac", "-ac", "2")
	for offset, want := range map[string]int64{"5": 4977, "0": 0} {
		film := filepath.Join(t.TempDir(), "a film whose sound starts "+offset+" s late (2020).mp4")
		testutil.GenerateMedia(t, film,
			"-f", "lavfi", "-i", "testsrc2=size=160x120:rate=60:duration=12",
			"-itsoffset", offset, "-i", "file:"+sound,
			"-map", "0:v", "-map", "1:a", "-c:v", "libx264", "-preset", "ultrafast",
			"-c:a", "copy", "-use_editlist", "0", "-t", "12")
		record, err := prober.Probe(t.Context(), execx.Film{Path: film})
		if err != nil {
			t.Fatal(err)
		}
		if len(record.Streams) != 2 || record.Streams[1].Kind != "audio" {
			t.Fatalf("record = %+v, want a picture and a sound", record)
		}
		if got := record.Streams[1].Audio.FirstPacketStretchMs; math.Abs(float64(got-want)) > 25 {
			t.Errorf("a sound muxed %s s late: its first packet's stretch is %d ms, want about %d", offset, got, want)
		}
	}
}

// D578, with the pinned ffprobe: a film lasts to where its longer track's data really ends, its
// picture's or its sound's, read from its tail: an MP4 whose picture ends first, and a Matroska file
// cut short, whose container still says the length it had, which a read sought past its data finds
// only the last of.
func TestProbe_AFilmLastsToWhereItsLongerTracksDataEnds(t *testing.T) {
	t.Parallel()
	runner, err := execx.NewRunner(testutil.FFmpegDirectory(t))
	if err != nil {
		t.Fatal(err)
	}
	pictureShort := filepath.Join(t.TempDir(), "clip.mp4")
	testutil.GenerateMedia(t, pictureShort,
		"-f", "lavfi", "-i", "testsrc2=size=160x120:rate=24:duration=7.3",
		"-f", "lavfi", "-i", "sine=f=1000:r=44100:d=12",
		"-map", "0:v", "-map", "1:a", "-c:v", "libx264", "-preset", "ultrafast", "-c:a", "aac", "-ac", "2")
	whole := filepath.Join(t.TempDir(), "film.mkv")
	testutil.GenerateMedia(t, whole,
		"-f", "lavfi", "-i", "testsrc2=size=160x120:rate=24:duration=12",
		"-f", "lavfi", "-i", "sine=f=1000:r=44100:d=12",
		"-map", "0:v", "-map", "1:a", "-c:v", "libx264", "-preset", "ultrafast", "-c:a", "aac", "-ac", "2")
	contents, err := os.ReadFile(whole)
	if err != nil {
		t.Fatal(err)
	}
	cutShort := filepath.Join(t.TempDir(), "cut.mkv")
	//nolint:gosec // the test's own temporary file
	if err := os.WriteFile(cutShort, contents[:len(contents)*6/10], 0o600); err != nil {
		t.Fatal(err)
	}
	prober := NewProber(runner, time.Minute)
	for _, test := range []struct {
		path                   string
		wantPicture, wantSound float64
		wantLength             float64
	}{
		{pictureShort, 7.3, 12, 12},
		{cutShort, 7.1, 7.1, 7.1},
	} {
		record, err := prober.Probe(t.Context(), execx.Film{Path: test.path})
		if err != nil {
			t.Fatal(err)
		}
		near := func(ms int64, want float64) bool { return math.Abs(float64(ms)/1000-want) < 0.15 }
		picture, sound := record.Streams[0], record.Streams[1]
		if !near(picture.DataEndMs, test.wantPicture) || !near(sound.DataEndMs, test.wantSound) ||
			!near(record.Format.DurationMs, test.wantLength) {
			t.Errorf("%s: the picture ends at %d ms, the sound at %d, the film lasts %d; "+
				"want about %.1f s, %.1f s and %.1f s",
				filepath.Base(test.path), picture.DataEndMs, sound.DataEndMs, record.Format.DurationMs,
				test.wantPicture, test.wantSound, test.wantLength)
		}
	}
}

// TestProbe_ReadsAPicturesSampleAspectRatio probes, with the pinned ffprobe, pictures whose pixels
// are not square, as a DVD's are: one given its pixels' shape (setsar), one its shown shape (-aspect),
// in Matroska and MP4, and a picture of square pixels, which reads as none (D579).
func TestProbe_ReadsAPicturesSampleAspectRatio(t *testing.T) {
	t.Parallel()
	runner, err := execx.NewRunner(testutil.FFmpegDirectory(t))
	if err != nil {
		t.Fatal(err)
	}
	prober := NewProber(runner, time.Minute)
	cases := []struct {
		name, file, size string
		shape            []string
		want             [2]int
	}{
		{"a PAL DVD's 16:9", "clip.mkv", "720x576", []string{"-vf", "setsar=64/45"}, [2]int{64, 45}},
		{"an NTSC DVD's 4:3", "clip.mp4", "720x480", []string{"-aspect", "4:3"}, [2]int{8, 9}},
		{"square pixels", "clip.mp4", "160x120", nil, [2]int{0, 0}},
	}
	for _, each := range cases {
		film := filepath.Join(t.TempDir(), each.file)
		testutil.GenerateMedia(t, film, append([]string{
			"-f", "lavfi", "-i", "testsrc2=size=" + each.size + ":rate=25:duration=1",
			"-c:v", "libx264", "-preset", "ultrafast",
		}, each.shape...)...)
		record, err := prober.Probe(t.Context(), execx.Film{Path: film})
		if err != nil {
			t.Fatal(err)
		}
		video := record.Streams[0].Video
		if got := [2]int{video.SampleAspectWidth, video.SampleAspectHeight}; got != each.want {
			t.Errorf("%s: its pixels read as %v, want %v", each.name, got, each.want)
		}
	}
}

// TestProbe_ReadsAPicturesFieldOrder holds that the pinned ffprobe says which field of an H.264
// picture coded as interlaced fields comes first, as file 3133's top first, and that a progressive
// picture says none (D645).
func TestProbe_ReadsAPicturesFieldOrder(t *testing.T) {
	t.Parallel()
	runner, err := execx.NewRunner(testutil.FFmpegDirectory(t))
	if err != nil {
		t.Fatal(err)
	}
	prober := NewProber(runner, time.Minute)
	cases := []struct {
		name   string
		fields []string
		want   string
	}{
		{"top first", testutil.InterlacedH264(), "tt"},
		{"progressive", nil, ""},
	}
	for _, each := range cases {
		film := filepath.Join(t.TempDir(), "clip.mp4")
		testutil.GenerateMedia(t, film, append([]string{
			"-f", "lavfi", "-i", "testsrc2=size=320x240:rate=50:duration=1",
			"-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p",
		}, each.fields...)...)
		record, err := prober.Probe(t.Context(), execx.Film{Path: film})
		if err != nil {
			t.Fatal(err)
		}
		if got := record.Streams[0].Video.FieldOrder; got != each.want {
			t.Errorf("%s: the field order reads as %q, want %q", each.name, got, each.want)
		}
	}
}

// TestProbe_FindsAPictureThatTurnsInterlacedPartWay holds that the pinned ffprobe, sampling a
// picture's fields along the film, finds an H.264 picture that is progressive for its first half and
// coded as interlaced fields, top first, for its second, which its stream says is progressive, and
// reads it as interlaced (the 12-13 batch's item 3). A picture progressive throughout staying so is
// TestProbe_ReadsAPicturesFieldOrder's.
func TestProbe_FindsAPictureThatTurnsInterlacedPartWay(t *testing.T) {
	t.Parallel()
	runner, err := execx.NewRunner(testutil.FFmpegDirectory(t))
	if err != nil {
		t.Fatal(err)
	}
	directory := t.TempDir()
	half := func(name, offset string, fields ...string) string {
		path := filepath.Join(directory, name)
		testutil.GenerateMedia(t, path, slices.Concat([]string{
			"-f", "lavfi", "-i", "testsrc2=size=320x240:rate=50:duration=2",
			"-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-g", "10",
		}, fields, []string{"-output_ts_offset", offset})...)
		return path
	}
	progressive := half("first.ts", "0", "-r", "25")
	interlaced := half("second.ts", "2", testutil.InterlacedH264()...)
	both := filepath.Join(directory, "film.mkv")
	testutil.GenerateMedia(t, both, "-i", "concat:"+progressive+"|"+interlaced, "-c", "copy")

	record, err := NewProber(runner, time.Minute).Probe(t.Context(), execx.Film{Path: both})
	if err != nil {
		t.Fatal(err)
	}
	if got := record.Streams[0].Video.FieldOrder; got != "tt" {
		t.Errorf("the field order reads as %q, want tt, from the pictures of its second half", got)
	}
}
