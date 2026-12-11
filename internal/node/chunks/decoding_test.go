// SPDX-License-Identifier: AGPL-3.0-or-later

package chunks

import (
	"bytes"
	"context"
	"errors"
	"log/slog"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/node/confine"
	"github.com/kstenerud/orpheum/internal/node/encode"
	"github.com/kstenerud/orpheum/internal/node/execx"
	"github.com/kstenerud/orpheum/internal/node/prepared"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
)

// lastOf is the last chunk a run made and its failure, without where it was decoded.
func lastOf(last int, _ encode.Decoding, err error) (int, error) { return last, err }

// gpuFailingFFmpeg is FFmpeg on a card that cannot decode the film: a run decoding on the GPU fails
// as FFmpeg does, after making the chunks of madeOnGPU; a run decoding on the CPU is fake's. It keeps
// every run's arguments.
type gpuFailingFFmpeg struct {
	fake      *fakeFFmpeg
	madeOnGPU *fakeFFmpeg
	runs      [][]string
}

func (ffmpeg *gpuFailingFFmpeg) RunWatched(ctx context.Context, run execx.WatchedRun) (execx.Ran, error) {
	ffmpeg.runs = append(ffmpeg.runs, run.Arguments)
	if !slices.Contains(run.Arguments, "-hwaccel") {
		return ffmpeg.fake.RunWatched(ctx, run)
	}
	failure := &execx.RunError{
		Tool: execx.FFmpeg, ExitStatus: 1, Err: errors.New("exit status 1"),
		StderrTail: "Impossible to convert between the formats supported by the filter 'Parsed_setpts_0' " +
			"and the filter 'auto_scale_0'",
	}
	if ffmpeg.madeOnGPU != nil {
		ffmpeg.madeOnGPU.err = failure
		return ffmpeg.madeOnGPU.RunWatched(ctx, run)
	}
	return execx.Ran{}, failure
}

// vaapiMakerOver is a maker encoding on VAAPI into a fresh prepared directory, with FFmpeg faked.
func vaapiMakerOver(t *testing.T, runner Runner) *Maker {
	t.Helper()
	return vaapiMakerLoggingTo(t, runner, slog.New(slog.DiscardHandler))
}

// vaapiMakerLoggingTo is vaapiMakerOver's maker, logging to logger.
func vaapiMakerLoggingTo(t *testing.T, runner Runner, logger *slog.Logger) *Maker {
	t.Helper()
	directory := t.TempDir()
	shelf := prepared.New(directory, prepared.Budget{MaxBytes: 1 << 30, DiskUsedLimitPercent: 100},
		clocktest.NewFake(time.Date(2026, 11, 27, 12, 0, 0, 0, time.UTC)), slog.New(slog.DiscardHandler))
	return NewMaker(runner, shelf, directory, encode.Encoding{Encoder: encode.EncoderVAAPI}, nil, logger)
}

// hevcQuality is a run of a quality of an HEVC film.
func hevcQuality(path string) nodeproto.MakeChunks {
	command := run(nodeproto.ChunkStream{Kind: nodeproto.StreamQuality, BitRateKbps: 1200, Height: 480})
	command.VideoCodec = "hevc"
	command.Video = nodeproto.BytesFile{RootPath: "/films", Path: []byte(path)}
	return command
}

// On VAAPI a quality of a codec the card may decode is decoded there first; when FFmpeg fails on it
// before a chunk, as it does at the first picture of a film the card cannot decode, the run is made
// again at once decoded on the CPU, exactly as before, and says so, and every later run of the film
// decodes on the CPU from the start, while another film still tries the GPU (the owner, 2026-11-27).
func TestMake_AQualityTheCardCannotDecodeIsMadeAgainDecodedOnTheCPU(t *testing.T) {
	t.Parallel()
	ffmpeg := &gpuFailingFFmpeg{fake: &fakeFFmpeg{}}
	maker := vaapiMakerOver(t, ffmpeg)
	command := hevcQuality("a.mkv")
	last, decodedOn, err := maker.Make(t.Context(), execx.Film{Path: "/films/a.mkv"}, command, nil)
	if err != nil || last != -1 || decodedOn != encode.DecodedOnCPU {
		t.Fatalf("the run ended %d, %q, %v; want it made decoded on the CPU", last, decodedOn, err)
	}
	if len(ffmpeg.runs) != 2 || !slices.Contains(ffmpeg.runs[0], "-hwaccel") {
		t.Fatalf("FFmpeg ran %q; want once decoding on the GPU, then once on the CPU", ffmpeg.runs)
	}
	onCPU := Arguments(execx.Film{Path: "/films/a.mkv"}, valueOfRawPath(ffmpeg.runs[1]), command,
		encode.Encoding{Encoder: encode.EncoderVAAPI}, encode.DecodedOnCPU)
	if !slices.Equal(ffmpeg.runs[1], onCPU) {
		t.Errorf("the run again was %q; want today's, decoded on the CPU, %q", ffmpeg.runs[1], onCPU)
	}

	_, decodedOn, err = maker.Make(t.Context(), execx.Film{Path: "/films/a.mkv"}, command, nil)
	if err != nil || decodedOn != encode.DecodedOnCPU || len(ffmpeg.runs) != 3 ||
		slices.Contains(ffmpeg.runs[2], "-hwaccel") {
		t.Errorf("the film's next run decoded on %q, %v, its FFmpeg %q; want the CPU from the start", decodedOn,
			err, ffmpeg.runs[2:])
	}
	other := hevcQuality("b.mkv")
	_, decodedOn, err = maker.Make(t.Context(), execx.Film{Path: "/films/b.mkv"}, other, nil)
	if err != nil || len(ffmpeg.runs) != 5 || !slices.Contains(ffmpeg.runs[3], "-hwaccel") ||
		decodedOn != encode.DecodedOnCPU {
		t.Errorf("another film's run decoded on %q, %v, its FFmpeg %q; want the GPU tried first", decodedOn,
			err, ffmpeg.runs[3:])
	}
}

// valueOfRawPath is the raw directory a run's arguments name, where its segment list is.
func valueOfRawPath(arguments []string) string {
	list := valueOf(arguments, "-segment_list")
	return list[:len(list)-len("/"+rawListName)]
}

// A run decoding on the GPU that FFmpeg fails after it made chunks keeps them and says the failure,
// as any failed run does, and is not made again; the film's next run decodes on the CPU.
func TestMake_ARunDecodedOnTheGPUThatFailedAfterAChunkIsNotMadeAgain(t *testing.T) {
	t.Parallel()
	ffmpeg := &gpuFailingFFmpeg{fake: &fakeFFmpeg{}, madeOnGPU: &fakeFFmpeg{
		raw: map[int][]byte{10: rawOf(24000, fragmentOf(0, 240, 0))}, numbers: []int{10},
	}}
	maker := vaapiMakerOver(t, ffmpeg)
	command := hevcQuality("a.mkv")
	last, decodedOn, err := maker.Make(t.Context(), execx.Film{Path: "/films/a.mkv"}, command, nil)
	if err == nil || last != 10 || decodedOn != encode.DecodedOnGPU || len(ffmpeg.runs) != 1 {
		t.Errorf("the run ended %d, %q, %v after %d runs; want chunk 10 kept, the failure said, once on the GPU",
			last, decodedOn, err, len(ffmpeg.runs))
	}
	if _, _, err := maker.Make(t.Context(), execx.Film{Path: "/films/a.mkv"}, command, nil); err != nil ||
		slices.Contains(ffmpeg.runs[len(ffmpeg.runs)-1], "-hwaccel") {
		t.Errorf("the film's next run: %v, %q; want it decoded on the CPU", err, ffmpeg.runs[len(ffmpeg.runs)-1])
	}
}

// Only FFmpeg's own failure moves a film to the CPU: a run stopped, or stalled, is the player's or
// the film's, and the next run still decodes on the GPU.
func TestMake_AStoppedOrStalledRunOnTheGPUIsNotMadeAgain(t *testing.T) {
	t.Parallel()
	for name, failure := range map[string]error{
		"stalled": &execx.StalledError{},
		"killed":  &execx.RunError{Tool: execx.FFmpeg, ExitStatus: -1, Err: errors.New("signal: killed")},
	} {
		fake := &fakeFFmpeg{err: failure}
		maker := vaapiMakerOver(t, fake)
		command := hevcQuality("a.mkv")
		_, decodedOn, err := maker.Make(t.Context(), execx.Film{Path: "/films/a.mkv"}, command, nil)
		if !errors.Is(err, failure) || decodedOn != encode.DecodedOnGPU ||
			!slices.Contains(fake.ran.Arguments, "-hwaccel") {
			t.Errorf("a %s run ended decoded on %q, %v, its last FFmpeg %q; want it on the GPU, its error, "+
				"not made again",
				name, decodedOn, err, fake.ran.Arguments)
		}
		fake.err = nil
		_, decodedOn, err = maker.Make(t.Context(), execx.Film{Path: "/films/a.mkv"}, command, nil)
		if err != nil || decodedOn != encode.DecodedOnGPU {
			t.Errorf("after a %s run the film's next decoded on %q, %v; want the GPU", name, decodedOn, err)
		}
	}
}

// Only a quality decodes a picture: a copied picture or a sound says nowhere, and on x264, Quick
// Sync and NVENC without a kernel cache a quality decodes on the CPU, as before; on VAAPI a codec
// FFmpeg has no VAAPI decoder for decodes on the CPU from the start.
func TestMake_WhereARunsPictureIsDecoded(t *testing.T) {
	t.Parallel()
	picture := run(nodeproto.ChunkStream{Kind: nodeproto.StreamPicture})
	fake := &fakeFFmpeg{}
	_, decodedOn, err := vaapiMakerOver(t, fake).Make(t.Context(), execx.Film{Path: "/a"}, picture, nil)
	if err != nil || decodedOn != "" {
		t.Errorf("a copied picture's run said it decoded on %q, %v; want nowhere", decodedOn, err)
	}
	for _, encoder := range []encode.Encoder{encode.EncoderX264, encode.EncoderNVENC} {
		if (encode.Encoding{Encoder: encoder}).DecodesOnGPU("hevc") {
			t.Errorf("%s decodes on the GPU; want only VAAPI and NVENC on its card", encoder)
		}
	}
	realVideo := hevcQuality("a.rm")
	realVideo.VideoCodec = "rv40"
	_, decodedOn, err = vaapiMakerOver(t, fake).Make(t.Context(), execx.Film{Path: "/a.rm"}, realVideo, nil)
	if err != nil || decodedOn != encode.DecodedOnCPU || slices.Contains(fake.ran.Arguments, "-hwaccel") {
		t.Errorf("RealVideo 4 on VAAPI decoded on %q, %v, its FFmpeg %q; want the CPU, as FFmpeg has no VAAPI "+
			"decoder for it", decodedOn, err, fake.ran.Arguments)
	}
}

// A quality decoded on the GPU is FFmpeg's command line decoded on the CPU but for VAAPI's decode
// options, just before the film, and its filter: its seek, its read, its re-timing, its keyframes,
// its time base, its cuts and its segments are the same, so its chunks start, are timed and are cut
// where the CPU's are, and one run's chunks follow another's in one store (the owner, 2026-11-27).
func TestArguments_AQualityDecodedOnTheGPUDiffersOnlyInItsDecodeAndItsFilter(t *testing.T) {
	t.Parallel()
	film := execx.Film{Path: "/films/a.mkv"}
	for _, command := range []nodeproto.MakeChunks{hevcQuality("a.mkv"), retimedQuality()} {
		onGPU := Arguments(film, "/r", command, encode.Encoding{Encoder: encode.EncoderVAAPI}, encode.DecodedOnGPU)
		onCPU := Arguments(film, "/r", command, encode.Encoding{Encoder: encode.EncoderVAAPI}, encode.DecodedOnCPU)
		input := slices.Index(onGPU, "-protocol_whitelist")
		decode := []string{"-hwaccel", "vaapi", "-hwaccel_device", "va", "-hwaccel_output_format", "vaapi"}
		if input < len(decode) || !slices.Equal(onGPU[input-len(decode):input], decode) {
			t.Errorf("decoded on the GPU: %q; want VAAPI's decode options just before the film is opened", onGPU)
			continue
		}
		withoutDecode := slices.Concat(onGPU[:input-len(decode)], onGPU[input:])
		filter := slices.Index(withoutDecode, "-vf") + 1
		if want := "setpts=PTS-STARTPTS,scale_vaapi=w=-2:h=480:format=nv12"; withoutDecode[filter] != want {
			t.Errorf("decoded on the GPU the filter is %q, want %q", withoutDecode[filter], want)
		}
		withoutDecode[filter] = onCPU[filter]
		if !slices.Equal(withoutDecode, onCPU) {
			t.Errorf("decoded on the GPU %q\non the CPU %q\nwant them the same but for the decode and the filter",
				onGPU, onCPU)
		}
	}
	for _, encoder := range []encode.Encoder{encode.EncoderX264, encode.EncoderNVENC} {
		encoding := encode.Encoding{Encoder: encoder}
		if !slices.Equal(Arguments(film, "/r", hevcQuality("a.mkv"), encoding, encode.DecodedOnGPU),
			Arguments(film, "/r", hevcQuality("a.mkv"), encoding, encode.DecodedOnCPU)) {
			t.Errorf("%s's run changes with where it is said to decode; want it untouched", encoder)
		}
	}
	picture := run(nodeproto.ChunkStream{Kind: nodeproto.StreamPicture})
	vaapi := encode.Encoding{Encoder: encode.EncoderVAAPI}
	if slices.Contains(Arguments(film, "/r", picture, vaapi, encode.DecodedOnGPU), "-hwaccel") {
		t.Error("a copied picture's run decodes on the GPU; want it to decode nothing")
	}
}

// retimedQuality is a quality of an HEVC film whose B-frames carry no display times.
func retimedQuality() nodeproto.MakeChunks {
	command := hevcQuality("a.mkv")
	command.NeedsPictureRetiming = true
	return command
}

// The run made again says only that it decoded on the CPU, so the failed try is logged with what
// FFmpeg said: without it nobody can tell a card that cannot decode a film from one never asked.
func TestMake_AFailedDecodeOnTheGPUIsLoggedWithWhatFFmpegSaid(t *testing.T) {
	t.Parallel()
	var logged bytes.Buffer
	maker := vaapiMakerLoggingTo(t, &gpuFailingFFmpeg{fake: &fakeFFmpeg{}},
		slog.New(slog.NewTextHandler(&logged, nil)))
	command := hevcQuality("a.mkv")
	for range 2 {
		if _, _, err := maker.Make(t.Context(), execx.Film{Path: "/films/a.mkv"}, command, nil); err != nil {
			t.Fatal(err)
		}
	}
	lines := strings.Split(strings.TrimSpace(logged.String()), "\n")
	if len(lines) != 1 {
		t.Fatalf("logged %q; want one line, for the one run that failed on the GPU", lines)
	}
	wants := []string{"logEvent=gpuDecodeFailed", "videoCodec=hevc", "isMadeAgain=true", "Impossible to convert"}
	for _, want := range wants {
		if !strings.Contains(lines[0], want) {
			t.Errorf("logged %q; want %q in it", lines[0], want)
		}
	}
}

// A quality of a picture coded as interlaced fields weaves each frame's fields into one picture
// before all else, on every encoder, decoded on the CPU even on VAAPI, where the card would decode
// its codec: one picture out for each in, so its keyframes and cuts are a progressive picture's. A
// progressive picture's run is as it was (D645; file 3133).
func TestArguments_AQualityOfAnInterlacedPictureIsDeinterlacedFirstOnTheCPU(t *testing.T) {
	t.Parallel()
	film := execx.Film{Path: "/films/a.mp4"}
	progressive := run(nodeproto.ChunkStream{Kind: nodeproto.StreamQuality, BitRateKbps: 1200, Height: 480})
	interlaced := progressive
	interlaced.IsPictureInterlaced = true
	for _, encoder := range []encode.Encoder{
		encode.EncoderX264, encode.EncoderNVENC, encode.EncoderVAAPI,
	} {
		encoding := encode.Encoding{Encoder: encoder}
		for _, decoding := range []encode.Decoding{encode.DecodedOnCPU, encode.DecodedOnGPU} {
			woven := Arguments(film, "/r", interlaced, encoding, decoding)
			if !strings.HasPrefix(valueOf(woven, "-vf"), execx.Deinterlace+",setpts=PTS-STARTPTS,scale=-2:480") {
				t.Errorf("%s, said to decode on the %s: the filter is %q; want the fields woven first, on the CPU",
					encoder, decoding, valueOf(woven, "-vf"))
			}
			if slices.Contains(woven, "-hwaccel") {
				t.Errorf("%s: an interlaced picture is decoded on the GPU: %q", encoder, woven)
			}
			plain := Arguments(film, "/r", progressive, encoding, encode.DecodedOnCPU)
			filter := slices.Index(woven, "-vf") + 1
			unwoven := slices.Clone(woven)
			unwoven[filter] = plain[filter]
			if !slices.Equal(unwoven, plain) || strings.Contains(plain[filter], "bwdif") {
				t.Errorf("%s: interlaced %q\nprogressive %q\nwant them the same but for the weave", encoder, woven,
					plain)
			}
		}
	}
	command := hevcQuality("a.mkv")
	command.IsPictureInterlaced = true
	if got := vaapiMakerOver(t, &fakeFFmpeg{}).DecodingOf(command); got != encode.DecodedOnCPU {
		t.Errorf("an interlaced HEVC quality on VAAPI decodes on the %s; want the CPU", got)
	}
}

// accessKeepingFFmpeg is gpuFailingFFmpeg keeping each run's access, and whether its kernel cache,
// when it had one, held the node's kernel while the run ran.
type accessKeepingFFmpeg struct {
	gpuFailingFFmpeg

	accesses    []confine.Access
	heldKernels []bool
}

func (ffmpeg *accessKeepingFFmpeg) RunWatched(ctx context.Context, run execx.WatchedRun) (execx.Ran, error) {
	ffmpeg.accesses = append(ffmpeg.accesses, run.Access)
	_, err := os.Stat(filepath.Join(run.Access.KernelCache, "kernel"))
	ffmpeg.heldKernels = append(ffmpeg.heldKernels, run.Access.KernelCache != "" && err == nil)
	return ffmpeg.gpuFailingFFmpeg.RunWatched(ctx, run)
}

// On NVENC whose trial on its card passed a quality is decoded on the card first, by CUDA, with its
// own copy of the node's kernel cache, in its raw directory, which is gone when the run ends; when
// FFmpeg fails on it, as it does at the first picture of an H.264 High 10 film no NVIDIA card
// decodes, the run is made again at once decoded on the CPU, with no kernel cache, exactly as
// before (D663 §3).
func TestMake_OnNVENCAQualityIsDecodedOnTheCardWithItsOwnKernelCacheOrMadeAgainOnTheCPU(t *testing.T) {
	t.Parallel()
	master := t.TempDir()
	if err := os.WriteFile(filepath.Join(master, "kernel"), []byte("compiled"), 0o600); err != nil {
		t.Fatal(err)
	}
	directory := t.TempDir()
	shelf := prepared.New(directory, prepared.Budget{MaxBytes: 1 << 30, DiskUsedLimitPercent: 100},
		clocktest.NewFake(time.Date(2026, 12, 9, 12, 0, 0, 0, time.UTC)), slog.New(slog.DiscardHandler))
	ffmpeg := &accessKeepingFFmpeg{gpuFailingFFmpeg: gpuFailingFFmpeg{fake: &fakeFFmpeg{}}}
	nvenc := encode.Encoding{Encoder: encode.EncoderNVENC, KernelCache: master}
	maker := NewMaker(ffmpeg, shelf, directory, nvenc, nil, slog.New(slog.DiscardHandler))
	command := hevcQuality("a.mkv")
	command.VideoCodec = "h264"
	last, decodedOn, err := maker.Make(t.Context(), execx.Film{Path: "/films/a.mkv"}, command, nil)
	if err != nil || last != -1 || decodedOn != encode.DecodedOnCPU {
		t.Fatalf("the run ended %d, %q, %v; want it made again decoded on the CPU", last, decodedOn, err)
	}
	if len(ffmpeg.runs) != 2 || valueOf(ffmpeg.runs[0], "-hwaccel") != "cuda" {
		t.Fatalf("FFmpeg ran %q; want once decoding on the card by CUDA, then once on the CPU", ffmpeg.runs)
	}
	onCard := ffmpeg.accesses[0].KernelCache
	if onCard == master || filepath.Dir(onCard) != valueOfRawPath(ffmpeg.runs[0]) || !ffmpeg.heldKernels[0] {
		t.Errorf("the run on the card had the kernel cache %q, holding the kernel: %v; want a copy of the "+
			"node's in its raw directory", onCard, ffmpeg.heldKernels[0])
	}
	if _, err := os.Stat(onCard); !errors.Is(err, os.ErrNotExist) {
		t.Errorf("the run's copy of the kernel cache is still there (%v); want it gone with the run", err)
	}
	onCPU := Arguments(execx.Film{Path: "/films/a.mkv"}, valueOfRawPath(ffmpeg.runs[1]), command, nvenc,
		encode.DecodedOnCPU)
	if ffmpeg.accesses[1].KernelCache != "" || !slices.Equal(ffmpeg.runs[1], onCPU) {
		t.Errorf("the run again was %q with %+v; want today's, decoded on the CPU, %q, with no kernel cache",
			ffmpeg.runs[1], ffmpeg.accesses[1], onCPU)
	}
}

// A quality of a codec the speed trials found the card cannot decode is decoded on the CPU from its
// first run, with no failed run on the card before it and no gpuDecodeFailed said, while a codec the
// card can decode still tries it first (D663 §4).
func TestMake_ACodecTheCardCannotDecodeIsDecodedOnTheCPUFromTheFirstRun(t *testing.T) {
	t.Parallel()
	directory := t.TempDir()
	shelf := prepared.New(directory, prepared.Budget{MaxBytes: 1 << 30, DiskUsedLimitPercent: 100},
		clocktest.NewFake(time.Date(2026, 12, 9, 12, 0, 0, 0, time.UTC)), slog.New(slog.DiscardHandler))
	ffmpeg := &gpuFailingFFmpeg{fake: &fakeFFmpeg{}}
	var log bytes.Buffer
	cardCannotDecode := func(videoCodec string) bool { return videoCodec == "hevc" }
	maker := NewMaker(ffmpeg, shelf, directory, encode.Encoding{Encoder: encode.EncoderVAAPI}, cardCannotDecode,
		slog.New(slog.NewTextHandler(&log, nil)))
	command := hevcQuality("a.mkv")
	if got := maker.DecodingOf(command); got != encode.DecodedOnCPU {
		t.Errorf("an HEVC quality the card cannot decode decodes on the %s; want the CPU", got)
	}
	_, decodedOn, err := maker.Make(t.Context(), execx.Film{Path: "/films/a.mkv"}, command, nil)
	if err != nil || decodedOn != encode.DecodedOnCPU || len(ffmpeg.runs) != 1 ||
		slices.Contains(ffmpeg.runs[0], "-hwaccel") {
		t.Errorf("the run decoded on %q, %v, its FFmpeg %q; want once, on the CPU", decodedOn, err, ffmpeg.runs)
	}
	if strings.Contains(log.String(), "gpuDecodeFailed") {
		t.Errorf("the log %q says a run on the card failed; want none tried there", log.String())
	}
	h264 := hevcQuality("b.mkv")
	h264.VideoCodec = "h264"
	if got := maker.DecodingOf(h264); got != encode.DecodedOnGPU {
		t.Errorf("an H.264 quality the card was not found unable to decode decodes on the %s; want the GPU", got)
	}
}

// sessionRefusingFFmpeg is FFmpeg on an NVIDIA card whose encode sessions are all open while isFull:
// a run encoding with NVENC fails as FFmpeg does when the card refuses its session, after making the
// chunks of madeBeforeRefusal; every other run is fake's. It keeps every run's arguments.
type sessionRefusingFFmpeg struct {
	fake              *fakeFFmpeg
	madeBeforeRefusal *fakeFFmpeg
	isFull            bool
	runs              [][]string
}

func (ffmpeg *sessionRefusingFFmpeg) RunWatched(ctx context.Context, run execx.WatchedRun) (execx.Ran, error) {
	ffmpeg.runs = append(ffmpeg.runs, run.Arguments)
	if !ffmpeg.isFull || encoderOf(run.Arguments) != "h264_nvenc" {
		return ffmpeg.fake.RunWatched(ctx, run)
	}
	refusal := &execx.RunError{
		Tool: execx.FFmpeg, ExitStatus: 234, Err: errors.New("exit status 234"),
		StderrTail: "[h264_nvenc @ 0x5] OpenEncodeSessionEx failed: incompatible client key (21): (no details)\n" +
			"[vost#0:0/h264_nvenc @ 0x6] [enc:h264_nvenc @ 0x7] Error while opening encoder - maybe incorrect " +
			"parameters such as bit_rate, rate, width or height.",
	}
	if ffmpeg.madeBeforeRefusal != nil {
		ffmpeg.madeBeforeRefusal.err = refusal
		return ffmpeg.madeBeforeRefusal.RunWatched(ctx, run)
	}
	return execx.Ran{}, refusal
}

// encoderOf is the video encoder a run's arguments name.
func encoderOf(arguments []string) string { return valueOf(arguments, "-c:v") }

// chunkTenFFmpeg is a fake FFmpeg that makes the run's first chunk, 10.
func chunkTenFFmpeg() *fakeFFmpeg {
	return &fakeFFmpeg{raw: map[int][]byte{10: rawOf(24000, fragmentOf(0, 240, 0))}, numbers: []int{10}}
}

// nvencMakerOver is a maker encoding on NVENC, decoding on its card, into a fresh prepared directory,
// with FFmpeg faked, logging to logger.
func nvencMakerOver(t *testing.T, runner Runner, logger *slog.Logger) *Maker {
	t.Helper()
	return nvencMakerIn(t, t.TempDir(), runner, logger)
}

// nvencMakerIn is nvencMakerOver's maker over directory, a prepared directory as a node starting finds it.
func nvencMakerIn(t *testing.T, directory string, runner Runner, logger *slog.Logger) *Maker {
	t.Helper()
	shelf := prepared.New(directory, prepared.Budget{MaxBytes: 1 << 30, DiskUsedLimitPercent: 100},
		clocktest.NewFake(time.Date(2026, 12, 9, 12, 0, 0, 0, time.UTC)), slog.New(slog.DiscardHandler))
	nvenc := encode.Encoding{Encoder: encode.EncoderNVENC, KernelCache: t.TempDir()}
	return NewMaker(runner, shelf, directory, nvenc, nil, logger)
}

// h264Quality is a run of a quality of an H.264 film, which NVENC's card decodes, into store.
func h264Quality(store string) nodeproto.MakeChunks {
	command := hevcQuality("a.mkv")
	command.VideoCodec, command.StoreDir = "h264", store
	return command
}

// A run the card refused an encode session, its sessions all open, is no decode failure: it is made
// again at once by x264 decoded on the CPU, its chunks told, and logged once; the video is not
// remembered as one the card cannot decode, so its next run in another store is decoded and encoded
// on the card again, while the store x264 made is continued by x264, whose init its chunks follow
// (D663).
func TestMake_ARunTheCardRefusedAnEncodeSessionIsMadeAgainByX264AndItsVideoNotMarked(t *testing.T) {
	t.Parallel()
	ffmpeg := &sessionRefusingFFmpeg{fake: chunkTenFFmpeg(), isFull: true}
	var log bytes.Buffer
	maker := nvencMakerOver(t, ffmpeg, slog.New(slog.NewTextHandler(&log, nil)))
	film := execx.Film{Path: "/films/a.mkv"}
	command := h264Quality("7/chunks-q1/0123456789abcdef")
	var told []int
	last, decodedOn, err := maker.Make(t.Context(), film, command, func(n int) { told = append(told, n) })
	if err != nil || last != 10 || decodedOn != encode.DecodedOnCPU || !slices.Equal(told, []int{10}) {
		t.Fatalf("the run ended %d, %q, %v, telling %v; want chunk 10 made again on the CPU", last, decodedOn, err,
			told)
	}
	if len(ffmpeg.runs) != 2 || valueOf(ffmpeg.runs[0], "-hwaccel") != "cuda" {
		t.Fatalf("FFmpeg ran %q; want once on the card, then once more", ffmpeg.runs)
	}
	byX264 := Arguments(film, valueOfRawPath(ffmpeg.runs[1]), command, encode.Software(), encode.DecodedOnCPU)
	if !slices.Equal(ffmpeg.runs[1], byX264) {
		t.Errorf("the run again was %q; want x264's, decoded on the CPU, %q", ffmpeg.runs[1], byX264)
	}
	wantLoggedOnce(t, log.String(), "level=INFO", "logEvent=encodeSessionRefused",
		"storeDir=7/chunks-q1/0123456789abcdef", "encoder=h264_nvenc", "isMadeAgain=true")
	ffmpeg.isFull = false
	wantCardTriedAgainAndStoreKeptOnX264(t, maker, ffmpeg, film, command)
}

// wantLoggedOnce fails t unless log is one line holding every one of wants.
func wantLoggedOnce(t *testing.T, log string, wants ...string) {
	t.Helper()
	lines := strings.Split(strings.TrimSpace(log), "\n")
	for _, want := range wants {
		if len(lines) != 1 || !strings.Contains(lines[0], want) {
			t.Errorf("logged %q; want one line with %q", lines, want)
		}
	}
}

// wantCardTriedAgainAndStoreKeptOnX264 fails t unless, once the card has a session free, another store
// of the video is decoded and encoded on the card while command's store, which x264 made, stays x264's.
func wantCardTriedAgainAndStoreKeptOnX264(
	t *testing.T, maker *Maker, ffmpeg *sessionRefusingFFmpeg, film execx.Film, command nodeproto.MakeChunks,
) {
	t.Helper()
	other := h264Quality("7/chunks-q2/0123456789abcdef")
	_, decodedOn, err := maker.Make(t.Context(), film, other, nil)
	if err != nil || decodedOn != encode.DecodedOnGPU || valueOf(ffmpeg.runs[2], "-hwaccel") != "cuda" ||
		encoderOf(ffmpeg.runs[2]) != "h264_nvenc" {
		t.Errorf("the video's next run decoded on %q, %v, its FFmpeg %q; want it on the card with NVENC", decodedOn,
			err, ffmpeg.runs[2])
	}
	if got := maker.DecodingOf(command); got != encode.DecodedOnCPU {
		t.Errorf("the store x264 made is said to decode on the %s; want the CPU", got)
	}
	_, decodedOn, err = maker.Make(t.Context(), film, command, nil)
	if err != nil || decodedOn != encode.DecodedOnCPU || encoderOf(ffmpeg.runs[3]) != "libx264" {
		t.Errorf("the store x264 made was continued on %q, %v, by %q; want x264, whose init its chunks follow",
			decodedOn, err, ffmpeg.runs[3])
	}
}

// A run the card refused an encode session after it made a chunk keeps it and says the refusal, and
// so does one whose store holds the card's encoder's chunks already: x264's chunks would not follow
// their init. Neither is made again, and the store's next run is the card's again.
func TestMake_ARunTheCardRefusedIsNotMadeAgainWhereItsStoreHoldsTheCardsChunks(t *testing.T) {
	t.Parallel()
	ffmpeg := &sessionRefusingFFmpeg{fake: chunkTenFFmpeg(), madeBeforeRefusal: chunkTenFFmpeg(), isFull: true}
	var log bytes.Buffer
	maker := nvencMakerOver(t, ffmpeg, slog.New(slog.NewTextHandler(&log, nil)))
	film := execx.Film{Path: "/films/a.mkv"}
	command := h264Quality("7/chunks-q1/0123456789abcdef")
	last, _, err := maker.Make(t.Context(), film, command, nil)
	if !encode.IsSessionRefused(err) || last != 10 || len(ffmpeg.runs) != 1 {
		t.Errorf("the run ended %d, %v after %d runs; want chunk 10 kept, the refusal said, not made again",
			last, err, len(ffmpeg.runs))
	}
	ffmpeg.madeBeforeRefusal = nil
	last, _, err = maker.Make(t.Context(), film, command, nil)
	if !encode.IsSessionRefused(err) || last != -1 || len(ffmpeg.runs) != 2 {
		t.Errorf("a run of the store holding the card's chunks ended %d, %v after %d runs; want the refusal "+
			"said, not made again", last, err, len(ffmpeg.runs))
	}
	if strings.Count(log.String(), "isMadeAgain=false") != 2 || strings.Contains(log.String(), "gpuDecodeFailed") {
		t.Errorf("logged %q; want each refusal not made again, and no decode failure", log.String())
	}
	ffmpeg.isFull = false
	_, decodedOn, err := maker.Make(t.Context(), film, command, nil)
	if err != nil || decodedOn != encode.DecodedOnGPU || encoderOf(ffmpeg.runs[2]) != "h264_nvenc" {
		t.Errorf("the store's next run decoded on %q, %v, by %q; want the card's", decodedOn, err, ffmpeg.runs[2])
	}
}
