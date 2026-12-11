// SPDX-License-Identifier: AGPL-3.0-or-later

package chunks

import (
	"bytes"
	"log/slog"
	"os"
	"path/filepath"
	"testing"

	"github.com/kstenerud/orpheum/internal/node/encode"
	"github.com/kstenerud/orpheum/internal/node/execx"
	"github.com/kstenerud/orpheum/internal/node/prepared"
	"github.com/kstenerud/orpheum/internal/nodeproto"
)

// storeEncoderOf is what command's store's EncoderFileName holds under maker's directory.
func storeEncoderOf(t *testing.T, maker *Maker, command nodeproto.MakeChunks) string {
	t.Helper()
	contents, err := os.ReadFile(filepath.Join(maker.directory, filepath.FromSlash(command.StoreDir), EncoderFileName))
	if err != nil {
		t.Fatal(err)
	}
	return string(contents)
}

// storeBegunWith makes command's store in maker's prepared directory holding an init and, where
// encoderFile is not nil, an EncoderFileName of encoderFile: a store as an earlier start of the node
// left it, begun before the file was written when there is none.
func storeBegunWith(t *testing.T, maker *Maker, command nodeproto.MakeChunks, encoderFile []byte) {
	t.Helper()
	shelf, isShelf := maker.keeper.(*prepared.Shelf)
	if !isShelf {
		t.Fatalf("the maker keeps its stores by %T; want a prepared shelf", maker.keeper)
	}
	rawPath, err := shelf.OpenStore(t.Context(), nodeproto.StoreManifest{
		StoreDir: command.StoreDir, Video: command.Video, Stream: command.Stream,
	})
	if err != nil {
		t.Fatal(err)
	}
	if err := shelf.CloseRun(rawPath); err != nil {
		t.Fatal(err)
	}
	if err := shelf.PutFile(command.StoreDir, InitName, rawOf(24000, fragmentOf(0, 240, 0))); err != nil {
		t.Fatal(err)
	}
	if encoderFile != nil {
		if err := shelf.PutFile(command.StoreDir, EncoderFileName, encoderFile); err != nil {
			t.Fatal(err)
		}
	}
}

// A store whose run the card refused, made again by x264, names x264 in its file, and a node started
// again, its card free, continues it by x264, whose init its chunks follow, not by NVENC: what the
// store was made by is no memory of one start of the node's (D663 note a; the owner, 2026-12-11).
func TestMake_AStoreWhoseRunFellBackToSoftwareRunsOnSoftwareAfterARestart(t *testing.T) {
	t.Parallel()
	ffmpeg := &sessionRefusingFFmpeg{fake: chunkTenFFmpeg(), isFull: true}
	maker := nvencMakerOver(t, ffmpeg, slog.New(slog.DiscardHandler))
	film, command := execx.Film{Path: "/films/a.mkv"}, h264Quality("7/chunks-q1/0123456789abcdef")
	_, decodedOn, err := maker.Make(t.Context(), film, command, nil)
	if err != nil || encoderOf(ffmpeg.runs[1]) != "libx264" {
		t.Fatalf("the refused run ended %q, %v, its FFmpeg %q; want it made again by x264", decodedOn, err, ffmpeg.runs)
	}
	if got := storeEncoderOf(t, maker, command); got != `{"encoder":"x264"}` {
		t.Errorf("the store's %s holds %q; want x264 named", EncoderFileName, got)
	}
	ffmpeg.isFull = false
	restarted := nvencMakerIn(t, maker.directory, ffmpeg, slog.New(slog.DiscardHandler))
	if got := restarted.DecodingOf(command); got != encode.DecodedOnCPU {
		t.Errorf("after a restart the store x264 made is said to decode on the %s; want the CPU", got)
	}
	_, decodedOn, err = restarted.Make(t.Context(), film, command, nil)
	if err != nil || decodedOn != encode.DecodedOnCPU || encoderOf(ffmpeg.runs[2]) != "libx264" {
		t.Errorf("after a restart the store x264 made was continued on %q, %v, by %q; want x264", decodedOn, err,
			ffmpeg.runs[2])
	}
	other := h264Quality("7/chunks-q2/0123456789abcdef")
	if _, _, err := restarted.Make(t.Context(), film, other, nil); err != nil ||
		encoderOf(ffmpeg.runs[3]) != "h264_nvenc" {
		t.Errorf("after a restart another store was made by %q, %v; want NVENC, the node's", ffmpeg.runs[3], err)
	}
}

// A store begun before its encoder was written in it, by a release before the file, is continued by
// the node's encoder, as it was then, and names it from that run on.
func TestMake_AStoreWithNoFileNamingItsEncoderRunsOnTheNodesEncoderAndNamesIt(t *testing.T) {
	t.Parallel()
	ffmpeg := &sessionRefusingFFmpeg{fake: chunkTenFFmpeg()}
	var log bytes.Buffer
	maker := nvencMakerOver(t, ffmpeg, slog.New(slog.NewTextHandler(&log, nil)))
	command := h264Quality("7/chunks-q1/0123456789abcdef")
	storeBegunWith(t, maker, command, nil)
	_, decodedOn, err := maker.Make(t.Context(), execx.Film{Path: "/films/a.mkv"}, command, nil)
	if err != nil || decodedOn != encode.DecodedOnGPU || encoderOf(ffmpeg.runs[0]) != "h264_nvenc" {
		t.Errorf("a store with no file was continued on %q, %v, by %q; want NVENC on its card", decodedOn, err,
			ffmpeg.runs[0])
	}
	if got := storeEncoderOf(t, maker, command); got != `{"encoder":"h264_nvenc"}` {
		t.Errorf("the store's %s then holds %q; want NVENC named", EncoderFileName, got)
	}
	if log.Len() != 0 {
		t.Errorf("logged %q; want nothing, a store with no file being no fault", log.String())
	}
}

// A store's file that cannot be read, or naming an encoder this node cannot run now, leaves the
// encoder of its init and chunks unknown: it is said at warn, and the store is dropped whole and made
// anew by the node's encoder, from a fresh init, which a new file names, so no chunk of another
// encoder follows that init (the owner, 2026-12-11).
func TestMake_AStoresFileUnreadableOrNamingAnEncoderNotTheNodesIsSaidAndTheStoreMadeAnew(t *testing.T) {
	t.Parallel()
	for name, contents := range map[string]string{
		"unreadable":       "h264_nvenc",
		"another's card":   `{"encoder":"h264_vaapi","card":"/dev/dri/renderD129"}`,
		"a retired encode": `{"encoder":"h264_qsv"}`,
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			ffmpeg := &sessionRefusingFFmpeg{fake: chunkTenFFmpeg()}
			var log bytes.Buffer
			maker := nvencMakerOver(t, ffmpeg, slog.New(slog.NewTextHandler(&log, nil)))
			command := h264Quality("7/chunks-q1/0123456789abcdef")
			storeBegunWith(t, maker, command, []byte(contents))
			oldInit := []byte("an init of an encoder unknown")
			for file, old := range map[string][]byte{InitName: oldInit, ChunkName(3): []byte("an old chunk")} {
				if err := maker.keeper.PutFile(command.StoreDir, file, old); err != nil {
					t.Fatal(err)
				}
			}
			_, _, err := maker.Make(t.Context(), execx.Film{Path: "/films/a.mkv"}, command, nil)
			if err != nil || encoderOf(ffmpeg.runs[0]) != "h264_nvenc" {
				t.Errorf("the store was made by %q, %v; want NVENC, the node's", ffmpeg.runs[0], err)
			}
			wantLoggedOnce(t, log.String(), "level=WARN", "logEvent=storeEncoderUnknown",
				"storeDir=7/chunks-q1/0123456789abcdef", "encoder=h264_nvenc", EncoderFileName)
			if got := storeEncoderOf(t, maker, command); got != `{"encoder":"h264_nvenc"}` {
				t.Errorf("the store's %s then holds %q; want NVENC named", EncoderFileName, got)
			}
			wantStoreMadeAnew(t, filepath.Join(maker.directory, filepath.FromSlash(command.StoreDir)), oldInit)
		})
	}
}

// wantStoreMadeAnew fails t unless the store at storePath holds none of its old chunk 3, an init other
// than oldInit, and the run's chunk 10.
func wantStoreMadeAnew(t *testing.T, storePath string, oldInit []byte) {
	t.Helper()
	if _, err := os.Stat(filepath.Join(storePath, ChunkName(3))); !os.IsNotExist(err) {
		t.Errorf("the store's old chunk 3 is still there (%v); want the store made anew", err)
	}
	madeInit, err := os.ReadFile(filepath.Join(storePath, InitName))
	if err != nil || bytes.Equal(madeInit, oldInit) {
		t.Errorf("the store's init is %q, %v; want a fresh one the run made", madeInit, err)
	}
	if _, err := os.Stat(filepath.Join(storePath, ChunkName(10))); err != nil {
		t.Errorf("the run's chunk 10 is not in the store made anew: %v", err)
	}
}

// A store whose file cannot be read is not dropped while another run writes it too: the run fails,
// and neither the other run's store nor its init is taken from under it.
func TestMake_AStoreOfAnEncoderUnknownIsNotDroppedWhileAnotherRunWritesIt(t *testing.T) {
	t.Parallel()
	ffmpeg := &sessionRefusingFFmpeg{fake: chunkTenFFmpeg()}
	maker := nvencMakerOver(t, ffmpeg, slog.New(slog.DiscardHandler))
	command := h264Quality("7/chunks-q1/0123456789abcdef")
	storeBegunWith(t, maker, command, []byte("h264_nvenc"))
	finishWriting := maker.keeper.MarkWriting(command.StoreDir)
	defer finishWriting()
	last, _, err := maker.Make(t.Context(), execx.Film{Path: "/films/a.mkv"}, command, nil)
	if err == nil || last != -1 || len(ffmpeg.runs) != 0 {
		t.Errorf("the run ended at %d, %v, running %q; want it failed before FFmpeg", last, err, ffmpeg.runs)
	}
	if !maker.hasInit(command) {
		t.Error("the store another run writes lost its init")
	}
}

// A store begun before the file was written, holding an init as the node's encoder changes (D668),
// is named the encoder before, so it is continued by the encoder its chunks follow.
func TestTakeEncoding_AStoreWithNoFileIsNamedTheEncoderBefore(t *testing.T) {
	t.Parallel()
	ffmpeg := &changingFFmpeg{fake: chunkTenFFmpeg()}
	maker := vaapiMakerOver(t, ffmpeg)
	command := h264Quality("7/chunks-q1/0123456789abcdef")
	storeBegunWith(t, maker, command, nil)
	if err := maker.TakeEncoding(encode.Encoding{Encoder: encode.EncoderNVENC, KernelCache: t.TempDir()}); err != nil {
		t.Fatal(err)
	}
	if got := storeEncoderOf(t, maker, command); got != `{"encoder":"h264_vaapi"}` {
		t.Errorf("the store's %s holds %q; want VAAPI, the encoder before, named", EncoderFileName, got)
	}
	if _, _, err := maker.Make(t.Context(), execx.Film{Path: "/films/a.mkv"}, command, nil); err != nil ||
		encoderOf(ffmpeg.lastRun()) != "h264_vaapi" {
		t.Errorf("the store was continued by %q, %v; want VAAPI, whose init its chunks follow", ffmpeg.lastRun(), err)
	}
}
