// SPDX-License-Identifier: AGPL-3.0-or-later

package chunks

import (
	"context"
	"log/slog"
	"testing"

	"github.com/kstenerud/orpheum/internal/node/encode"
	"github.com/kstenerud/orpheum/internal/node/execx"
)

// changingFFmpeg is a fake FFmpeg recording each run's arguments, which calls whileGoing, once, as its
// first run goes: the node's encoder changing under a run.
type changingFFmpeg struct {
	fake       *fakeFFmpeg
	whileGoing func()
	runs       [][]string
}

func (ffmpeg *changingFFmpeg) RunWatched(ctx context.Context, run execx.WatchedRun) (execx.Ran, error) {
	ffmpeg.runs = append(ffmpeg.runs, run.Arguments)
	if ffmpeg.whileGoing != nil {
		whileGoing := ffmpeg.whileGoing
		ffmpeg.whileGoing = nil
		whileGoing()
	}
	return ffmpeg.fake.RunWatched(ctx, run)
}

// lastRun is the arguments of ffmpeg's last run.
func (ffmpeg *changingFFmpeg) lastRun() []string { return ffmpeg.runs[len(ffmpeg.runs)-1] }

// NVENC's trial on its card, refused at the start and passing once tried again, has every store's next
// run decoded on the card, a store begun decoded on the CPU too: its chunks follow the one init
// whichever decoded them, as a video the card fails to decode falls back to the CPU in its store
// (D663 §3, D668).
func TestTakeEncoding_NVENCNowOnItsCardIsTakenByEveryStoreBegunOrNot(t *testing.T) {
	t.Parallel()
	ffmpeg := &changingFFmpeg{fake: chunkTenFFmpeg()}
	maker := nvencMakerOver(t, ffmpeg, slog.New(slog.DiscardHandler))
	onCard := maker.encoder
	if err := maker.TakeEncoding(encode.Encoding{Encoder: encode.EncoderNVENC}); err != nil {
		t.Fatal(err)
	}
	film, begun := execx.Film{Path: "/films/a.mkv"}, h264Quality("7/chunks-q1/0123456789abcdef")
	if _, decodedOn, err := maker.Make(t.Context(), film, begun, nil); err != nil || decodedOn != encode.DecodedOnCPU {
		t.Fatalf("NVENC decoding on the CPU made %q, %v; want the store begun on the CPU", decodedOn, err)
	}
	if err := maker.TakeEncoding(onCard); err != nil {
		t.Fatal(err)
	}
	for _, command := range []string{begun.StoreDir, "7/chunks-q2/0123456789abcdef"} {
		_, decodedOn, err := maker.Make(t.Context(), film, h264Quality(command), nil)
		if err != nil || decodedOn != encode.DecodedOnGPU || valueOf(ffmpeg.lastRun(), "-hwaccel") != "cuda" ||
			encoderOf(ffmpeg.lastRun()) != "h264_nvenc" {
			t.Errorf("store %s then decoded on %q, %v, by %q; want NVENC on its card", command, decodedOn, err,
				ffmpeg.lastRun())
		}
	}
}

// Another encoder chosen once a refused trial was tried again makes only the stores begun from then:
// a store holding an init, and one whose run was going as it changed, are continued by the encoder
// their chunks follow, while they hold an init (D663 note b, D668).
func TestTakeEncoding_AnotherEncoderLeavesTheStoresBegunAndGoingOnTheirs(t *testing.T) {
	t.Parallel()
	ffmpeg := &changingFFmpeg{fake: chunkTenFFmpeg()}
	maker := vaapiMakerOver(t, ffmpeg)
	film := execx.Film{Path: "/films/a.mkv"}
	begun, going := h264Quality("7/chunks-q1/0123456789abcdef"), h264Quality("7/chunks-q2/0123456789abcdef")
	if _, _, err := maker.Make(t.Context(), film, begun, nil); err != nil {
		t.Fatal(err)
	}
	nvenc := encode.Encoding{Encoder: encode.EncoderNVENC, KernelCache: t.TempDir()}
	ffmpeg.whileGoing = func() {
		if err := maker.TakeEncoding(nvenc); err != nil {
			t.Error(err)
		}
	}
	_, _, err := maker.Make(t.Context(), film, going, nil)
	if err != nil || encoderOf(ffmpeg.lastRun()) != "h264_vaapi" {
		t.Fatalf("the run going as the encoder changed ran %q, %v; want VAAPI's to its end", ffmpeg.lastRun(), err)
	}
	for _, command := range []string{begun.StoreDir, going.StoreDir} {
		if _, _, err := maker.Make(t.Context(), film, h264Quality(command), nil); err != nil ||
			encoderOf(ffmpeg.lastRun()) != "h264_vaapi" {
			t.Errorf("store %s was continued by %q, %v; want VAAPI, whose init its chunks follow", command,
				ffmpeg.lastRun(), err)
		}
	}
	fresh := h264Quality("7/chunks-q3/0123456789abcdef")
	if _, decodedOn, err := maker.Make(t.Context(), film, fresh, nil); err != nil ||
		encoderOf(ffmpeg.lastRun()) != "h264_nvenc" || decodedOn != encode.DecodedOnGPU {
		t.Errorf("a store begun after the change was made by %q on %q, %v; want NVENC on its card",
			ffmpeg.lastRun(), decodedOn, err)
	}
}

// A store kept on the encoder its chunks were made by, evicted and begun again by the node's encoder
// now, follows the new init: its later runs are the node's encoder's, not the one it was kept on
// (D663 note b, D668).
func TestTakeEncoding_AStoreBegunAgainAfterItsEvictionTakesTheNodesEncoder(t *testing.T) {
	t.Parallel()
	ffmpeg := &changingFFmpeg{fake: chunkTenFFmpeg()}
	maker := vaapiMakerOver(t, ffmpeg)
	film, store := execx.Film{Path: "/films/a.mkv"}, h264Quality("7/chunks-q1/0123456789abcdef")
	if _, _, err := maker.Make(t.Context(), film, store, nil); err != nil {
		t.Fatal(err)
	}
	if err := maker.TakeEncoding(encode.Encoding{Encoder: encode.EncoderNVENC, KernelCache: t.TempDir()}); err != nil {
		t.Fatal(err)
	}
	// The store evicted: its init gone, as from a prepared directory emptied (tests remove no files).
	emptied := vaapiMakerOver(t, ffmpeg)
	maker.directory, maker.keeper = emptied.directory, emptied.keeper
	for range 2 {
		if _, _, err := maker.Make(t.Context(), film, store, nil); err != nil ||
			encoderOf(ffmpeg.lastRun()) != "h264_nvenc" {
			t.Errorf("the store begun again was made by %q, %v; want NVENC, the node's now", ffmpeg.lastRun(), err)
		}
	}
}
