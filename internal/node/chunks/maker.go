// SPDX-License-Identifier: AGPL-3.0-or-later

package chunks

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"math"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"time"

	"github.com/kstenerud/orpheum/internal/node/confine"
	"github.com/kstenerud/orpheum/internal/node/encode"
	"github.com/kstenerud/orpheum/internal/node/execx"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// InitName is a store's initialisation segment, which every chunk of it follows.
const InitName = "init.mp4"

// ChunkName is chunk n's file in its store.
func ChunkName(n int) string { return fmt.Sprintf("%05d.m4s", n) }

// TimelineOffsetMs is where the film's start is on every stream's timeline: every chunk's time is
// its time in the film plus this. A sound's first frame, the encoder's priming, comes before the
// film's start, and a picture's first decode before its keyframe is shown; neither may be before
// zero, and moving every stream alike keeps them in step.
const TimelineOffsetMs = 10_000

// aacPriming is how many samples FFmpeg's AAC encoder puts before the sound it was given: a sound
// run's first raw file starts that much before the run's start (slow-links.md §10).
const aacPriming = 1024

// How a run is watched: a grace before its first chunk, and a window it may go without one.
const (
	runStartGrace  = time.Minute
	runStallWindow = 2 * time.Minute
	// The speed a run is assumed to make chunks at: half of real time, before one has said.
	unmeasuredRealtimeFactor = 0.5
)

// storeDirPattern is a store's directory: <file_id>/chunks-<stream>/<grid_id>.
var storeDirPattern = regexp.MustCompile(`^\d+/chunks-[a-z0-9-]+/[0-9a-f]{16,64}$`)

// rawNamePattern is the shape of a raw file's name the run's FFmpeg is told to write: %05d.mp4.
var rawNamePattern = regexp.MustCompile(`^\d{5,9}\.mp4$`)

// ErrBadRun is a run whose store or chunks are not of a run's shape.
var ErrBadRun = errors.New("not a run of chunks")

// Keeper keeps the prepared directory, where the stores are: prepared.Shelf.
type Keeper interface {
	MakeRoom(ctx context.Context) error
	MarkWriting(dir string) (finishWriting func())
	// OpenStore makes the store, if it is not there, with its manifest, and a raw directory of its
	// own for this run's FFmpeg; it returns the raw directory's absolute path.
	OpenStore(ctx context.Context, manifest nodeproto.StoreManifest) (rawPath string, err error)
	// PutFile writes name into the store whole, so no reader sees part of it.
	PutFile(storeDir, name string, contents []byte) error
	// DiscardRaw removes one of a run's raw files once it is made into a chunk, or dropped.
	DiscardRaw(rawPath, name string) error
	// CloseRun removes the run's raw directory once it has ended.
	CloseRun(rawPath string) error
}

// Runner runs FFmpeg watched: execx.Runner.
type Runner interface {
	RunWatched(ctx context.Context, run execx.WatchedRun) (execx.Ran, error)
}

// Maker makes runs of chunks in the node's prepared directory.
type Maker struct {
	runner    Runner
	keeper    Keeper
	directory string
	// cardCannotDecode is what the node's speed trials found of its card; nil is nothing known.
	cardCannotDecode CardCannotDecode
	logger           *slog.Logger

	mutex sync.Mutex
	// encoder is the node's encoder, which a run encodes with unless its store keeps another
	// (storeEncodings): the one its start chose, or the one chosen again once the trials its card
	// refused a session were tried again (TakeEncoding, D668). Guarded by mutex.
	encoder encode.Encoding
	// decodedOnCPU are the videos, by root and path, a run decoding on the GPU failed on: every later
	// run of them decodes on the CPU, for the node's life. Guarded by mutex.
	decodedOnCPU map[string]bool
	// storeEncodings are the stores, by directory, whose runs encode with an encoder other than the
	// node's, while the store holds an init, for the node's life (keptEncodingOfLocked): every chunk of
	// a store follows its one init, and the encoders' parameter sets differ (D663 note b). A store whose
	// init a run made again by the software encoder put, the card having refused its encode session,
	// keeps x264 (D663 note a); one that held an init, or whose run was going, when the node's encoder
	// changed keeps the encoder its chunks were made by (TakeEncoding, D668). Guarded by mutex.
	storeEncodings map[string]encode.Encoding
}

// CardCannotDecode is whether the node's card was found to decode no picture of videoCodec at all, as
// its speed trials found once they ended (speedtrial.Trials.CardCannotDecode, D663 §4): false while
// that is not known, and for a codec the card decodes at one bit depth and not another.
type CardCannotDecode func(videoCodec string) bool

// NewMaker returns a maker writing under directory, the prepared directory, encoding with encoder,
// decoding on the CPU from the start every quality of a codec cardCannotDecode names (nil names none),
// and telling logger each video the card could not decode.
func NewMaker(
	runner Runner, keeper Keeper, directory string, encoder encode.Encoding, cardCannotDecode CardCannotDecode,
	logger *slog.Logger,
) *Maker {
	return &Maker{
		runner: runner, keeper: keeper, directory: directory, encoder: encoder,
		cardCannotDecode: cardCannotDecode, logger: logger, decodedOnCPU: map[string]bool{},
		storeEncodings: map[string]encode.Encoding{},
	}
}

// check refuses a run that is not of a run's shape before anything is made.
func check(command nodeproto.MakeChunks) error {
	if !storeDirPattern.MatchString(command.StoreDir) {
		return fmt.Errorf("%w: the store %q", ErrBadRun, command.StoreDir)
	}
	if command.FirstChunk < 0 || len(command.BoundsMs) < 2 {
		return fmt.Errorf("%w: chunk %d with %d bounds", ErrBadRun, command.FirstChunk, len(command.BoundsMs))
	}
	for index := 1; index < len(command.BoundsMs); index++ {
		if command.BoundsMs[index] <= command.BoundsMs[index-1] {
			return fmt.Errorf("%w: bounds not rising at %d", ErrBadRun, index)
		}
	}
	isSound := command.Stream.Kind.IsSound()
	if isSound != (command.Stream.Sound != nil) {
		return fmt.Errorf("%w: a %s stream with a sound of %v", ErrBadRun,
			command.Stream.Kind, command.Stream.Sound)
	}
	if err := checkLeadIn(command); err != nil {
		return err
	}
	stream := command.Stream
	if stream.Kind == nodeproto.StreamQuality && (stream.BitRateKbps <= 0 || stream.Height <= 0) {
		return fmt.Errorf("%w: a quality of %d kb/s at %dp", ErrBadRun, stream.BitRateKbps, stream.Height)
	}
	return nil
}

// checkLeadIn refuses a run led in that may not be, from the run's first chunk or after it, and a
// lead-in's time on a run not led in (nodeproto.MakeChunks.IsLedIn).
func checkLeadIn(command nodeproto.MakeChunks) error {
	isLeadInWrong := !mayBeLedIn(command.Stream.Kind) || command.FirstChunk == 0 || command.LeadInMs < 0 ||
		command.LeadInMs >= command.BoundsMs[0]
	if command.IsLedIn && isLeadInWrong || !command.IsLedIn && command.LeadInMs != 0 {
		return fmt.Errorf("%w: a lead-in at %d ms", ErrBadRun, command.LeadInMs)
	}
	return nil
}

// mayBeLedIn is whether a run of kind past the film's first chunk may be led in from the chunk before
// (nodeproto.MakeChunks.IsLedIn): a sound's or a copied picture's; never a quality's, which decodes
// from its start.
func mayBeLedIn(kind nodeproto.ChunkStreamKind) bool {
	return kind.IsSound() || kind == nodeproto.StreamPicture
}

// Make makes the run's chunks of source, a film the caller has checked, in order, telling onChunk
// each one as it is in its store, and returns the last it made, or -1 for none, and where a quality's
// picture was decoded ("" for a run that decodes none). A chunk is in the store whole and at its time
// in the film once told; a run that fails or is stopped keeps the chunks it made.
//
// A quality the node's encoder decodes on the GPU (encode.Encoding.DecodesOnGPU) is first made so,
// unless its codec is one the speed trials found the card cannot decode (CardCannotDecode).
// When FFmpeg fails on it, as it does at the first picture of one the card cannot decode
// (encode.Encoding.DecodeArguments), the video is decoded on the CPU from then on, and a run that made
// no chunk is made again at once, decoded on the CPU exactly as every quality was before. A stall is
// not retried: it is the film's or the disk's, not the decoder's. Each such failure is logged
// (gpuDecodeFailed), since the run made again says only that it decoded on the CPU.
//
// A run the card refused an encode session, its sessions all open (encode.IsSessionRefused), is not
// a decode failure, and nothing is remembered of its video (D663). Where it made no chunk and its
// store holds no init, so no chunk of the node's encoder, it is made again at once by the software
// encoder (encode.Software), decoded on the CPU, and the store's later runs encode so while it holds
// an init: every chunk of a store follows its one init, and the two encoders' parameter sets differ.
// Any other keeps what it made and returns the refusal, which the node tells the core as busy
// (nodeproto.RefusedBusy, D667). Each refusal is logged (encodeSessionRefused), at INFO: the card is
// busy, not broken (go.md §10).
func (maker *Maker) Make(
	ctx context.Context, source execx.Film, command nodeproto.MakeChunks, onChunk func(n int),
) (int, encode.Decoding, error) {
	if err := check(command); err != nil {
		return -1, "", err
	}
	if err := maker.keeper.MakeRoom(ctx); err != nil {
		return -1, "", fmt.Errorf("make chunks of %s: %w", command.StoreDir, err)
	}
	finishWriting := maker.keeper.MarkWriting(command.StoreDir)
	defer finishWriting()
	hasInit := maker.hasInit(command)
	encoding, decoding := maker.encodingOf(command, hasInit)
	last, err := maker.makeRun(ctx, source, command, onChunk, encoding, decoding)
	switch {
	case ctx.Err() == nil && encode.IsSessionRefused(err):
		isMadeAgain := last < 0 && !hasInit
		maker.logger.InfoContext(ctx, "the card refused a run an encode session; its sessions are all open",
			slogx.EventKey, "encodeSessionRefused", "storeDir", command.StoreDir,
			"encoder", string(encoding.Encoder), "isMadeAgain", isMadeAgain)
		if isMadeAgain {
			encoding, decoding = encode.Software(), encode.DecodedOnCPU
			maker.keepEncoding(command, encoding)
			last, err = maker.makeRun(ctx, source, command, onChunk, encoding, decoding)
		}
	case decoding == encode.DecodedOnGPU && IsDecodeFailure(ctx, err):
		maker.decodeOnCPU(command)
		maker.logger.WarnContext(ctx, "a run decoding on the GPU failed; its video is decoded on the CPU from now",
			slogx.EventKey, "gpuDecodeFailed", "storeDir", command.StoreDir, "videoCodec", command.VideoCodec,
			"isMadeAgain", last < 0, "why", err.Error())
		if last < 0 {
			decoding = encode.DecodedOnCPU
			last, err = maker.makeRun(ctx, source, command, onChunk, encoding, decoding)
		}
	}
	maker.keepRunsEncoding(command, encoding, err == nil)
	if command.Stream.Kind != nodeproto.StreamQuality {
		decoding = ""
	}
	return last, decoding, err
}

// hasInit is whether the run's store holds an init an earlier run put, which its chunks follow.
func (maker *Maker) hasInit(command nodeproto.MakeChunks) bool {
	_, err := os.Lstat(filepath.Join(maker.directory, filepath.FromSlash(command.StoreDir), InitName))
	return err == nil
}

// encodingOf is the encoding a run of command encodes with, its store holding an init or not, and where
// it decodes its picture: the encoding its store keeps (keptEncodingOfLocked), x264's on the CPU;
// otherwise the node's, decoded as DecodingOf says.
func (maker *Maker) encodingOf(command nodeproto.MakeChunks, hasInit bool) (encode.Encoding, encode.Decoding) {
	maker.mutex.Lock()
	encoding, isKept := maker.keptEncodingOfLocked(command, hasInit)
	maker.mutex.Unlock()
	if isKept && encoding.Encoder == encode.EncoderX264 {
		return encoding, encode.DecodedOnCPU
	}
	return encoding, maker.DecodingOf(command)
}

// keptEncodingOfLocked is the encoding command's store keeps (storeEncodings), and true, while it
// holds an init; else the node's, and false: a store whose init has gone, evicted, starts afresh.
// Called with mutex held.
func (maker *Maker) keptEncodingOfLocked(command nodeproto.MakeChunks, hasInit bool) (encode.Encoding, bool) {
	if kept, isKept := maker.storeEncodings[command.StoreDir]; isKept && hasInit {
		return kept, true
	}
	return maker.encoder, false
}

// keepEncoding has the later runs of command's store encode with encoding while it holds an init.
func (maker *Maker) keepEncoding(command nodeproto.MakeChunks, encoding encode.Encoding) {
	maker.mutex.Lock()
	defer maker.mutex.Unlock()
	maker.storeEncodings[command.StoreDir] = encoding
}

// keepRunsEncoding has the later runs of command's store encode with encoding, an ended run's: kept
// where it is another encoder than the node's now, the node's encoder having changed while the run
// went (TakeEncoding, D668), and, the run made, its init written, forgotten where it is the node's, as
// a store evicted and begun again by the node's encoder is.
func (maker *Maker) keepRunsEncoding(command nodeproto.MakeChunks, encoding encode.Encoding, isMade bool) {
	if !maker.hasInit(command) {
		return
	}
	maker.mutex.Lock()
	defer maker.mutex.Unlock()
	switch {
	case !isSameEncoder(encoding, maker.encoder):
		maker.storeEncodings[command.StoreDir] = encoding
	case isMade:
		delete(maker.storeEncodings, command.StoreDir)
	}
}

// isSameEncoder is whether chunks of one and of other follow one init: the same encoder on the same
// card, wherever each decoded its picture (D663 note b).
func isSameEncoder(one, other encode.Encoding) bool {
	return one.Encoder == other.Encoder && one.Card == other.Card
}

// TakeEncoding has the runs that start from now encode with encoding, the node's encoder chosen again
// once the trials its card refused an encode session at the start were tried again (D668). Where it
// is the same encoder on the same card, NVENC now decoding on its card, every store takes it, as a
// store's chunks follow its one init wherever each run decoded. Where it is another, every store
// holding an init now, and every store whose run is going, keeps the encoder its chunks were made by
// while it holds one (storeEncodings), and only a store begun from now is made by the new: every
// chunk of a store follows its one init, and the encoders' parameter sets differ (D663 note b). A
// run going keeps its own encoding to its end.
func (maker *Maker) TakeEncoding(encoding encode.Encoding) error {
	inits, err := filepath.Glob(filepath.Join(maker.directory, "*", "chunks-*", "*", InitName))
	if err != nil {
		return fmt.Errorf("list the stores begun before the encoder changed: %w", err)
	}
	maker.mutex.Lock()
	defer maker.mutex.Unlock()
	previous := maker.encoder
	maker.encoder = encoding
	if isSameEncoder(previous, encoding) {
		return nil
	}
	for _, init := range inits {
		storeDir, relErr := filepath.Rel(maker.directory, filepath.Dir(init))
		storeDir = filepath.ToSlash(storeDir)
		if relErr != nil || !storeDirPattern.MatchString(storeDir) {
			continue
		}
		if _, isKept := maker.storeEncodings[storeDir]; !isKept {
			maker.storeEncodings[storeDir] = previous
		}
	}
	return nil
}

// videoKey names a run's video in decodedOnCPU: its root and its path.
func videoKey(command nodeproto.MakeChunks) string {
	return command.Video.RootPath + "\x00" + string(command.Video.Path)
}

// DecodingOf is where a run's picture is decoded: on the GPU for a quality its store's encoder decodes
// there (keptEncodingOfLocked), unless a run decoding the video there failed or, on the node's own
// encoder, the speed trials found the card decodes none of its codec; otherwise on the CPU. A picture
// coded as interlaced fields is decoded on the CPU, where its fields are woven into frames
// (execx.Deinterlace, D645), and so is a quality whose store the software encoder makes.
func (maker *Maker) DecodingOf(command nodeproto.MakeChunks) encode.Decoding {
	if command.Stream.Kind != nodeproto.StreamQuality || command.IsPictureInterlaced {
		return encode.DecodedOnCPU
	}
	hasInit := maker.hasInit(command)
	maker.mutex.Lock()
	encoding, isKept := maker.keptEncodingOfLocked(command, hasInit)
	isDecodedOnCPU := maker.decodedOnCPU[videoKey(command)]
	maker.mutex.Unlock()
	if isDecodedOnCPU || !encoding.DecodesOnGPU(command.VideoCodec) ||
		(!isKept && maker.cardCannotDecode != nil && maker.cardCannotDecode(command.VideoCodec)) {
		return encode.DecodedOnCPU
	}
	return encode.DecodedOnGPU
}

// decodeOnCPU has every later run of the command's video decode on the CPU.
func (maker *Maker) decodeOnCPU(command nodeproto.MakeChunks) {
	maker.mutex.Lock()
	defer maker.mutex.Unlock()
	maker.decodedOnCPU[videoKey(command)] = true
}

// IsDecodeFailure is whether a run's err is FFmpeg's own failure, exiting of itself while the run was
// wanted: not a stall, a stop, a failure of the node's, or the card refusing the encoder a session,
// its sessions all open (encode.IsSessionRefused, D663), which says nothing of its decoder. A run
// decoding on the GPU that fails so is made again decoded on the CPU, here and in a speed trial
// (internal/node/speedtrial).
func IsDecodeFailure(ctx context.Context, err error) bool {
	var failure *execx.RunError
	var stalled *execx.StalledError
	return ctx.Err() == nil && errors.As(err, &failure) && failure.ExitStatus > 0 && !errors.As(err, &stalled) &&
		!encode.IsSessionRefused(err)
}

// takeEvery is how often a run's FFmpeg reports its progress, at which its finished chunks are taken
// (rawTaker.takeFinished): at FFmpeg's default half second a playback's first chunk, listed finished
// 105 to 420 ms into its run, was taken at 320 to 650 ms (staging, 2026-12-06). It is asked of
// execx, not in Arguments, which the chunks' recipes are raised with: no chunk is made otherwise.
const takeEvery = 50 * time.Millisecond

// makeRun runs FFmpeg once for the run, encoding with encoding, its picture decoded as decoding says,
// in a raw directory of its own, and makes what it finishes into chunks.
func (maker *Maker) makeRun(
	ctx context.Context, source execx.Film, command nodeproto.MakeChunks, onChunk func(n int),
	encoding encode.Encoding, decoding encode.Decoding,
) (int, error) {
	rawPath, err := maker.keeper.OpenStore(ctx, nodeproto.StoreManifest{
		StoreDir: command.StoreDir, Video: command.Video, Stream: command.Stream,
	})
	if err != nil {
		return -1, err
	}
	defer func() { _ = maker.keeper.CloseRun(rawPath) }() //nolint:errcheck // eviction takes what is left
	taker := &rawTaker{command: command, keeper: maker.keeper, rawPath: rawPath, onChunk: onChunk, lastChunk: -1}
	storePath := filepath.Join(maker.directory, filepath.FromSlash(command.StoreDir))
	isOnGPU := command.Stream.Kind == nodeproto.StreamQuality && encoding.UsesGPU()
	access := confine.Access{Read: source.Readable(), Write: []string{storePath}, UsesGPU: isOnGPU}
	if decoding == encode.DecodedOnGPU {
		// A copy of the node's kernel cache in the run's raw directory, which CloseRun removes with
		// it, so the run starts without compiling scale_cuda's kernel and cannot spoil the node's
		// (D663 §3).
		if access.KernelCache, err = encoding.KernelCacheCopy(rawPath); err != nil {
			return -1, fmt.Errorf("make chunks of %s: %w", command.StoreDir, err)
		}
	}
	span := time.Duration(command.BoundsMs[len(command.BoundsMs)-1]-runStartMs(command)) * time.Millisecond
	trace := TraceOf(ctx)
	if trace.Shaped != nil {
		trace.Shaped(shapeOf(command, encoding, decoding))
	}
	watch := execx.Watch{
		StartGrace: runStartGrace, StallWindow: runStallWindow, ProgressEvery: takeEvery,
		Deadline: execx.DeadlineFor(time.Duration(float64(span) / unmeasuredRealtimeFactor)),
		OnProgress: func(progress execx.Progress) {
			if trace.Progressed != nil {
				trace.Progressed(progress)
			}
			_ = taker.takeFinished() //nolint:errcheck // a failed take is kept, and said when the run ends
		},
	}
	ended := make(chan struct{})
	looked := lookAtRaw(trace, rawPath, ended)
	defer func() { close(ended); <-looked }()
	_, runErr := maker.runner.RunWatched(ctx, execx.WatchedRun{
		Access:    access,
		Arguments: Arguments(source, rawPath, command, encoding, decoding),
		Watch:     watch,
		Film:      source.Stream,
	})
	// What FFmpeg finished before it ended or was stopped is made into chunks either way.
	taker.end(runErr == nil)
	takeErr := taker.takeFinished()
	if runErr != nil {
		return taker.last(), fmt.Errorf("make chunks of %s: %w", command.StoreDir, runErr)
	}
	return taker.last(), takeErr
}

// rawTaker makes the raw files FFmpeg has finished into chunks, in order, as its list names them.
type rawTaker struct {
	command nodeproto.MakeChunks
	keeper  Keeper
	rawPath string
	onChunk func(n int)

	mutex sync.Mutex
	taken int // guarded by mutex: how many of the list's lines are taken
	// soundSamples is how many samples the run's sound has before the next raw file; guarded.
	soundSamples int64
	lastChunk    int // guarded by mutex
	// hasInit is whether the run has put the store's init; guarded by mutex.
	hasInit bool
	// hasEnded is whether FFmpeg has ended, and hasEndedCleanly whether it ended of itself, at the
	// run's end, and not stopped or failing; guarded by mutex.
	hasEnded, hasEndedCleanly bool
	failed                    error // guarded by mutex: the first failure, after which nothing more is taken
	// listedLateMs is how late the muxer's list times a copied picture's run, known (isLatenessKnown)
	// once the run's first raw file is listed (noteListedLate); guarded by mutex.
	listedLateMs    int64
	isLatenessKnown bool
}

// noteListedLate reads, from a copied picture's run's first raw file, how late the muxer's list times
// the run: by as long as the run's first keyframe is shown after it is decoded. The copy's times are
// moved to start at zero by their decode times (-avoid_negative_ts make_zero), and the list times each
// raw file by when its pictures are shown, so every time in it but the run's start is that much
// late: 83 ms for most keyframes of an HEVC film, and 292 ms for one with six pictures shown before
// it and decoded after it, which the span's check, allowing 250 ms, refused at every try (file 2893,
// production, 2026-11-28; idiosyncrasies.md). Zero for every other stream, whose lists are not late.
func (taker *rawTaker) noteListedLate(name string) error {
	if taker.isLatenessKnown || taker.command.Stream.Kind != nodeproto.StreamPicture {
		return nil
	}
	raw, err := os.ReadFile(filepath.Join(taker.rawPath, name)) //nolint:gosec // a raw file's name, checked by take
	if err != nil {
		return fmt.Errorf("read raw %s: %w", name, err)
	}
	init, fragments, err := Split(raw)
	if err != nil {
		return fmt.Errorf("raw %s: %w", name, err)
	}
	scale, err := Timescale(init)
	if err != nil {
		return fmt.Errorf("raw %s: %w", name, err)
	}
	shownAfter, err := FirstShownAfterDecode(fragments)
	if err != nil {
		return fmt.Errorf("raw %s: %w", name, err)
	}
	taker.listedLateMs, taker.isLatenessKnown = shownAfter*1000/int64(scale), true
	return nil
}

// end says FFmpeg has ended, cleanly or not: the run's last chunk is taken only then.
func (taker *rawTaker) end(isClean bool) {
	taker.mutex.Lock()
	defer taker.mutex.Unlock()
	taker.hasEnded, taker.hasEndedCleanly = true, isClean
}

func (taker *rawTaker) last() int {
	taker.mutex.Lock()
	defer taker.mutex.Unlock()
	return taker.lastChunk
}

// takeFinished takes every raw file the list names that is not taken yet. It is called from
// FFmpeg's progress, on another goroutine, and once more after FFmpeg has ended.
func (taker *rawTaker) takeFinished() error {
	taker.mutex.Lock()
	defer taker.mutex.Unlock()
	if taker.failed != nil {
		return taker.failed
	}
	listed, err := os.ReadFile(filepath.Join(taker.rawPath, rawListName))
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	if err != nil {
		taker.failed = fmt.Errorf("read the run's list: %w", err)
		return taker.failed
	}
	lines := strings.Split(string(listed), "\n")
	// The last line is whole only once it ends with a newline.
	for ; taker.taken < len(lines)-1; taker.taken++ {
		err := taker.take(lines[taker.taken])
		if errors.Is(err, errNotYet) {
			return nil
		}
		if err != nil {
			taker.failed = err
			return err
		}
	}
	return nil
}

// errNotYet is the run's last chunk listed before FFmpeg has ended: whether a cut closed it or
// FFmpeg's end did is not known yet.
var errNotYet = errors.New("the run's last chunk waits for FFmpeg to end")

// take makes one listed raw file into its chunk, or drops it: a run's lead-in, or what FFmpeg
// wrote past the run's last chunk. A file whose span is not its chunk's fails the run, and is never
// made a chunk: FFmpeg cut it elsewhere, or was stopped in it and listed it (idiosyncrasies.md).
func (taker *rawTaker) take(line string) error {
	entry, err := parseListed(line)
	if err != nil {
		return err
	}
	command := taker.command
	entry.number -= rawNumberShift(command) // the chunk the raw file is
	name, number := entry.name, entry.number
	lastOfRun := command.FirstChunk + len(command.BoundsMs) - 2
	if number == lastOfRun && !taker.hasEnded {
		return errNotYet
	}
	defer func() { _ = taker.keeper.DiscardRaw(taker.rawPath, name) }() //nolint:errcheck // eviction takes what is left
	if number > lastOfRun {
		return nil
	}
	if !rawNamePattern.MatchString(name) {
		return fmt.Errorf("the run's list names %q, not a raw file of its own", name)
	}
	if err := taker.noteListedLate(name); err != nil {
		return err
	}
	isClosedByTheEnd := number == lastOfRun && taker.hasEndedCleanly
	if spanErr := checkSpan(command, entry, taker.listedLateMs, isClosedByTheEnd); spanErr != nil {
		return spanErr
	}
	return taker.makeChunk(entry)
}

// makeChunk makes a listed raw file into its chunk, at its time in the film, putting the store's
// init first if the run has not; a run's lead-in is dropped, a sound's counted first.
func (taker *rawTaker) makeChunk(entry listed) error {
	name, number := entry.name, entry.number
	command := taker.command
	if number < command.FirstChunk && !command.Stream.Kind.IsSound() {
		return nil // a copied picture's lead-in, dropped uncounted
	}
	raw, err := os.ReadFile(filepath.Join(taker.rawPath, name)) //nolint:gosec // a raw file's name, checked above
	if err != nil {
		return fmt.Errorf("read raw %s: %w", name, err)
	}
	init, fragments, err := Split(raw)
	if err != nil {
		return fmt.Errorf("raw %s: %w", name, err)
	}
	scale, err := Timescale(init)
	if err != nil {
		return fmt.Errorf("raw %s: %w", name, err)
	}
	start, err := taker.startTicks(entry, init, fragments, int64(scale))
	if err != nil {
		return fmt.Errorf("raw %s: %w", name, err)
	}
	if number < command.FirstChunk {
		return nil // a sound's lead-in, counted and dropped
	}
	if !taker.hasInit {
		if putErr := taker.keeper.PutFile(command.StoreDir, InitName, init); putErr != nil {
			return putErr
		}
		taker.hasInit = true
	}
	retimed, err := Retime(fragments, uint64(start)) //nolint:gosec // a time in the film, never negative
	if err != nil {
		return fmt.Errorf("raw %s: %w", name, err)
	}
	if putErr := taker.keeper.PutFile(command.StoreDir, ChunkName(number), retimed); putErr != nil {
		return putErr
	}
	taker.lastChunk = number
	if taker.onChunk != nil {
		taker.onChunk(number)
	}
	return nil
}

// startTicks is where a listed raw file's first sample is decoded in the film, in its track's ticks.
// A picture's chunk starts with its keyframe, shown at its bound: it is decoded that much earlier
// as its composition offset says. A sound's starts after the run's samples before it, from the
// run's start less the encoder's priming; it counts this file's samples for the next. A sound
// copied ends where the muxer lists it ending, at the source's own time in the film, the next
// packet's or its last's end (copiedSoundTimes), and starts as long before that as its samples last:
// the list's start of a run's first file is not a packet's, and its first packet's time is moved.
func (taker *rawTaker) startTicks(entry listed, init, fragments []byte, scale int64) (int64, error) {
	command, number := taker.command, entry.number
	if command.Stream.Kind == nodeproto.StreamSoundCopied {
		lasting, err := Duration(init, fragments)
		if err != nil {
			return 0, err
		}
		endTicks := int64(math.Round((entry.endSeconds + TimelineOffsetMs/1000.0) * float64(scale)))
		return endTicks - lasting, nil
	}
	if command.Stream.Kind != nodeproto.StreamSound {
		shownAfter, err := FirstShownAfterDecode(fragments)
		if err != nil {
			return 0, err
		}
		return (command.BoundsMs[number-command.FirstChunk]+TimelineOffsetMs)*scale/1000 - shownAfter, nil
	}
	samples, err := Samples(fragments)
	if err != nil {
		return 0, err
	}
	start := (runStartMs(command)+TimelineOffsetMs)*scale/1000 - aacPriming + taker.soundSamples*aacFrameSamples
	taker.soundSamples += samples
	return start, nil
}

// aacFrameSamples is how many samples one AAC frame, one MP4 sample of it, holds.
const aacFrameSamples = 1024
