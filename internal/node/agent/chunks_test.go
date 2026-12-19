// SPDX-License-Identifier: AGPL-3.0-or-later

package agent

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/node/chunks"
	"github.com/kstenerud/orpheum/internal/node/encode"
	"github.com/kstenerud/orpheum/internal/node/execx"
	"github.com/kstenerud/orpheum/internal/node/namedfile"
	"github.com/kstenerud/orpheum/internal/node/nodetest"
	"github.com/kstenerud/orpheum/internal/node/prepared"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// fakeChunkMaker makes every chunk of the run in turn, telling each, and ends; a run of a store
// named "...failing..." fails after its first chunk, as FFmpeg does on bytes it cannot read, and
// one named "...panicking..." panics, as the node's own code reading FFmpeg's output might. One named
// "...slow..." makes its first chunk and runs until it is stopped, one named "...full..." finds the
// disk with no room, and one named "...stalled..." is stopped by the watchdog.
type fakeChunkMaker struct{}

func (fakeChunkMaker) Make(
	ctx context.Context, _ execx.Film, command nodeproto.MakeChunks, onChunk func(n int),
) (int, encode.Decoding, error) {
	switch {
	case strings.Contains(command.StoreDir, "panicking"):
		panic("a box shorter than its header")
	case strings.Contains(command.StoreDir, "slow"):
		onChunk(command.FirstChunk)
		<-ctx.Done()
		return command.FirstChunk, "", ctx.Err()
	case strings.Contains(command.StoreDir, "full"):
		return -1, "", fmt.Errorf("make %s: %w", command.StoreDir, prepared.ErrNoRoom)
	case strings.Contains(command.StoreDir, "stalled"):
		return -1, "", fmt.Errorf("make %s: %w", command.StoreDir, errStalled)
	}
	last := command.FirstChunk + len(command.BoundsMs) - 2
	if strings.Contains(command.StoreDir, "failing") {
		last = command.FirstChunk
	}
	for n := command.FirstChunk; n <= last; n++ {
		onChunk(n)
	}
	if strings.Contains(command.StoreDir, "failing") {
		return last, "", errors.New("ffmpeg: Invalid data found when processing input")
	}
	return last, "", nil
}

// sendMakeChunks sends the core's command to make chunks as job.
func (core *fakeCore) sendMakeChunks(job int64, command nodeproto.MakeChunks) {
	core.commands <- nodeproto.Command{
		CommandSeq: job, JobID: job,
		Work: nodeproto.Work{Type: nodeproto.CommandMakeChunks, MakeChunks: &command},
	}
}

// receiveChunksReport is the next run's report the node posts.
func receiveChunksReport(t *testing.T, core *fakeCore) nodeproto.MakeChunksReport {
	t.Helper()
	select {
	case result := <-core.chunkRuns:
		return *result.MakeChunks
	case <-t.Context().Done():
	}
	t.Fatal("no run of chunks reached the core")
	return nodeproto.MakeChunksReport{}
}

// receiveChunksMade is the next count chunks the core is told are made, and how far the run said it
// was at each, when it said.
func receiveChunksMade(t *testing.T, core *fakeCore, count int) (told []int, fractions []float64) {
	t.Helper()
	for len(told) < count {
		select {
		case progress := <-core.progress:
			if progress.ChunksMadeThrough == nil {
				continue
			}
			told = append(told, *progress.ChunksMadeThrough)
			if progress.Fraction != nil {
				fractions = append(fractions, *progress.Fraction)
			}
		case <-t.Context().Done():
			t.Fatalf("the core was told chunks %v; want %d", told, count)
		}
	}
	return told, fractions
}

// The node makes chunks only of the video the core named, tells the core each chunk as it is
// made, and says how far a run got however it ended (D247 §10).
func TestAgent_MakesChunksOfOnlyTheVideoTheCoreNamedAndSaysEachAsItIsMade(t *testing.T) {
	t.Parallel()
	video, _, core := startExtractionAgent(t)
	core.sendMakeChunks(1, nodeproto.MakeChunks{
		Video: video, StoreDir: "1/chunks-picture/0123456789abcdef", FirstChunk: 4,
		BoundsMs: []int64{8000, 10000, 12000}, Stream: nodeproto.ChunkStream{Kind: nodeproto.StreamPicture},
	})
	told, fractions := receiveChunksMade(t, core, 2)
	if told[0] != 4 || told[1] != 5 {
		t.Errorf("the core was told chunks %v; want 4 then 5, each as it is made", told)
	}
	if !slices.Equal(fractions, []float64{0.5, 1}) {
		t.Errorf("the core was told the run is %v done; want half, then all, of its two chunks", fractions)
	}
	if done := receiveChunksReport(t, core); done.State != nodeproto.RunDone || done.LastChunk != 5 {
		t.Errorf("the run ended %+v; want done through chunk 5", done)
	}
	failing := nodeproto.MakeChunks{
		Video: video, StoreDir: "1/chunks-failing/0123456789abcdef", FirstChunk: 0,
		BoundsMs: []int64{0, 2000, 4000}, Stream: nodeproto.ChunkStream{Kind: nodeproto.StreamPicture},
	}
	core.sendMakeChunks(2, failing)
	if failed := receiveChunksReport(t, core); failed.State != nodeproto.RunFailed || failed.LastChunk != 0 ||
		!strings.Contains(failed.Failure, "Invalid data") {
		t.Errorf("a run FFmpeg failed ended %+v; want failed through chunk 0, in FFmpeg's words", failed)
	}
	changed := failing
	changed.Video.PayloadHash = strings.Repeat("0", 64)
	core.sendMakeChunks(3, changed)
	if refused := receiveChunksReport(t, core); refused.State != nodeproto.RunRefused ||
		refused.RefusalCode != nodeproto.RefusedChanged || refused.LastChunk != -1 {
		t.Errorf("a run of a changed video ended %+v; want refused untried (D100)", refused)
	}
}

// A run of a video renamed away from its path is refused untried and named gone, so the core reads
// another place of it (D363 §8).
func TestAgent_ARunOfAVideoGoneFromItsPathIsRefusedAsGone(t *testing.T) {
	t.Parallel()
	video, _, core := startExtractionAgent(t)
	video.Path = []byte("renamed-away.mkv")
	core.sendMakeChunks(1, nodeproto.MakeChunks{
		Video: video, StoreDir: "1/chunks-picture/0123456789abcdef", FirstChunk: 0,
		BoundsMs: []int64{0, 2000}, Stream: nodeproto.ChunkStream{Kind: nodeproto.StreamPicture},
	})
	if refused := receiveChunksReport(t, core); refused.State != nodeproto.RunRefused ||
		refused.RefusalCode != nodeproto.RefusedGone || refused.LastChunk != -1 {
		t.Errorf("a run of a video gone from its path ended %+v; want refused untried, gone", refused)
	}
}

// A job whose work panics in the node's own code ends alone and says why to the core; the node goes
// on, and makes the next run (D248 §2).
func TestAgent_AJobThatPanicsSaysSoAndTheNodeGoesOn(t *testing.T) {
	t.Parallel()
	video, _, core := startExtractionAgent(t)
	core.sendMakeChunks(1, nodeproto.MakeChunks{
		Video: video, StoreDir: "1/chunks-panicking/0123456789abcdef", FirstChunk: 0,
		BoundsMs: []int64{0, 2000}, Stream: nodeproto.ChunkStream{Kind: nodeproto.StreamPicture},
	})
	select {
	case crashed := <-core.crashes:
		if crashed.JobID != 1 || !strings.Contains(crashed.Crashed, "a box shorter than its header") {
			t.Errorf("the node said %+v; want job 1's crash, with the panic", crashed)
		}
	case <-t.Context().Done():
		t.Fatal("the node said nothing of the job that panicked")
	}
	core.sendMakeChunks(2, nodeproto.MakeChunks{
		Video: video, StoreDir: "1/chunks-picture/0123456789abcdef", FirstChunk: 0,
		BoundsMs: []int64{0, 2000}, Stream: nodeproto.ChunkStream{Kind: nodeproto.StreamPicture},
	})
	if done := receiveChunksReport(t, core); done.State != nodeproto.RunDone {
		t.Errorf("the next run ended %+v; want it made, the node going on", done)
	}
}

// pacedChunkMaker makes every chunk of the run in turn, each taking chunkTakes of its clock, and
// ends; a run of a store named "...failing..." fails after its first chunk, one named
// "...waiting..." waits after its first chunk until it is stopped, and one named "...gpu..." says its
// picture was decoded on the GPU (decodedOnOf).
type pacedChunkMaker struct {
	clock      *clocktest.Fake
	chunkTakes time.Duration
}

func (maker pacedChunkMaker) Make(
	ctx context.Context, _ execx.Film, command nodeproto.MakeChunks, onChunk func(n int),
) (int, encode.Decoding, error) {
	last := command.FirstChunk + len(command.BoundsMs) - 2
	for chunk := command.FirstChunk; chunk <= last; chunk++ {
		maker.clock.Advance(maker.chunkTakes)
		onChunk(chunk)
		switch {
		case strings.Contains(command.StoreDir, "failing"):
			return chunk, "", errors.New("ffmpeg: Invalid data found when processing input")
		case strings.Contains(command.StoreDir, "waiting"):
			<-ctx.Done()
			return chunk, "", ctx.Err()
		}
	}
	return last, decodedOnOf(command), nil
}

// decodedOnOf is where a paced run says its picture was decoded: on the GPU for a store named
// "...gpu...", and nowhere, as a run decoding no picture says, otherwise.
func decodedOnOf(command nodeproto.MakeChunks) encode.Decoding {
	if strings.Contains(command.StoreDir, "gpu") {
		return encode.DecodedOnGPU
	}
	return ""
}

// checkLogLine fails the test unless line holds every one of parts.
func checkLogLine(t *testing.T, line string, parts ...string) {
	t.Helper()
	for _, part := range parts {
		if !strings.Contains(line, part) {
			t.Errorf("logged %s; want it to hold %s", line, part)
		}
	}
}

// A run of chunks, however it ends, is logged with the chunks it made, the film they span, the wall
// time it took, its speed, the time to open its film and to its first chunk: whether a run keeps
// ahead of a player who seeks into it (playback-in-practice.md §3), how much of its start is
// FFmpeg's (D512), and, for a quality, where its picture was decoded.
func TestAgent_ARunOfChunksIsLoggedWithTheFilmItMadeAndHowFast(t *testing.T) {
	t.Parallel()
	core, socket := startFakeCore(t)
	clock := clocktest.NewFake(time.Date(2026, 10, 6, 12, 0, 0, 0, time.UTC))
	logs := &testutil.Log{}
	root, _ := startAgentWithWorkers(t, socket, Workers{
		Scanner: fakeScanner{}, Artworker: fakeArtworker{}, Subtitler: fakeSubtitler{},
		ThroughReader: fakeThroughReader{},
		ChunkMaker:    pacedChunkMaker{clock: clock, chunkTakes: 600 * time.Millisecond},
	}, func(node *Agent) {
		node.clock = clock
		node.logger = slog.New(slog.NewJSONHandler(logs, nil))
	})
	if err := os.WriteFile(filepath.Join(root.Path(), "film.mkv"), []byte("a film"), 0o600); err != nil {
		t.Fatal(err)
	}
	video := nodeproto.BytesFile{
		RootPath: root.Path(), Path: []byte("film.mkv"), PayloadHash: nodetest.PayloadHashHex(t, "a film"),
	}
	run := func(storeDir string) nodeproto.MakeChunks {
		return nodeproto.MakeChunks{
			Video: video, StoreDir: storeDir, FirstChunk: 4, BoundsMs: []int64{8000, 10000, 12000, 14000},
			Stream: nodeproto.ChunkStream{Kind: nodeproto.StreamPicture},
		}
	}
	// Three chunks of two seconds each in 1.8 s: 3.3 times real time.
	core.sendMakeChunks(1, run("1/chunks-picture/0123456789abcdef"))
	receiveChunksReport(t, core)
	checkLogLine(t, logs.AwaitEvent(t, "chunkRunFinished"), `"level":"INFO"`, `"jobId":1,`,
		`"fileId":1,`, `"stream":"picture",`, `"storeDir":"1/chunks-picture/0123456789abcdef"`,
		`"firstChunk":4,`, `"lastChunk":6,`, `"waitedForSlotMs":0,`, `"chunksMade":3,`,
		`"filmMadeMs":6000,`, `"wallTimeMs":1800,`, `"speed":3.3,`, `"filmOpenedAfterMs":0,`,
		`"firstChunkAfterMs":600`)
	if line := logs.AwaitEvent(t, "chunkRunFinished"); strings.Contains(line, "decodedOn") {
		t.Errorf("a run decoding no picture logged %s; want no decodedOn", line)
	}
	core.sendMakeChunks(2, run("1/chunks-failing/0123456789abcdef"))
	receiveChunksReport(t, core)
	checkLogLine(t, logs.AwaitEvent(t, "chunkRunFailed"), `"level":"WARN"`,
		`"jobId":2,`, `"fileId":1,`, `"stream":"failing",`, `"lastChunk":4,`,
		`"why":"ffmpeg: Invalid data`, `"chunksMade":1,`, `"filmMadeMs":2000,`,
		`"wallTimeMs":600,`, `"speed":3.3,`, `"firstChunkAfterMs":600`)
	core.sendMakeChunks(3, run("1/chunks-waiting/0123456789abcdef"))
	for {
		if progress := testutil.Receive(t, core.progress, "job 3's first chunk"); progress.JobID == 3 &&
			progress.ChunksMadeThrough != nil {
			break
		}
	}
	core.commands <- nodeproto.Command{CommandSeq: 4, JobID: 3, Work: nodeproto.Work{Type: nodeproto.CommandCancel}}
	checkLogLine(t, logs.AwaitEvent(t, "chunkRunCancelled"), `"jobId":3,`,
		`"storeDir":"1/chunks-waiting/0123456789abcdef"`, `"lastChunk":4,`, `"chunksMade":1,`,
		`"filmMadeMs":2000,`, `"wallTimeMs":600,`, `"firstChunkAfterMs":600`)
	// A quality says where its picture was decoded.
	core.sendMakeChunks(5, run("1/chunks-gpu/0123456789abcdef"))
	receiveChunksReport(t, core)
	logs.AwaitEvent(t, "chunkRunFinished", `"jobId":5,`, `"decodedOn":"gpu"`)
}

// Each chunk a run makes is logged with its playback, the time it took to make beside the film it
// holds: one made slower than its film plays at info, the others at debug (D761 §4). The run's own
// line names its playback too.
func TestAgent_EachChunkMadeIsLoggedWithItsMakingTimeBesideItsLength(t *testing.T) {
	t.Parallel()
	core, socket := startFakeCore(t)
	clock := clocktest.NewFake(time.Date(2026, 12, 19, 12, 0, 0, 0, time.UTC))
	logs := &testutil.Log{}
	root, _ := startAgentWithWorkers(t, socket, Workers{
		Scanner: fakeScanner{}, Artworker: fakeArtworker{}, Subtitler: fakeSubtitler{},
		ThroughReader: fakeThroughReader{},
		ChunkMaker:    pacedChunkMaker{clock: clock, chunkTakes: 3 * time.Second},
	}, func(node *Agent) {
		node.clock = clock
		node.logger = slog.New(slog.NewJSONHandler(logs, &slog.HandlerOptions{Level: slog.LevelDebug}))
	})
	if err := os.WriteFile(filepath.Join(root.Path(), "film.mkv"), []byte("a film"), 0o600); err != nil {
		t.Fatal(err)
	}
	// Chunk 4 holds 2 s of film and chunk 5 holds 4 s, each made in 3 s.
	core.sendMakeChunks(1, nodeproto.MakeChunks{
		Video: nodeproto.BytesFile{
			RootPath: root.Path(), Path: []byte("film.mkv"), PayloadHash: nodetest.PayloadHashHex(t, "a film"),
		},
		StoreDir: "1/chunks-q700k432p/0123456789abcdef", FirstChunk: 4, BoundsMs: []int64{8000, 10000, 14000},
		Stream: nodeproto.ChunkStream{Kind: nodeproto.StreamPicture}, PlaybackID: 42,
	})
	receiveChunksReport(t, core)
	checkLogLine(t, logs.AwaitEvent(t, "chunkMade", `"chunk":4,`), `"level":"INFO"`, `"playbackId":42,`,
		`"fileId":1,`, `"stream":"q700k432p",`, `"madeMs":3000,`, `"lengthMs":2000`)
	checkLogLine(t, logs.AwaitEvent(t, "chunkMade", `"chunk":5,`), `"level":"DEBUG"`, `"playbackId":42,`,
		`"madeMs":3000,`, `"lengthMs":4000`)
	logs.AwaitEvent(t, "chunkRunFinished", `"playbackId":42,`)
}

// A run refused because its file changed or left its path since the scan is logged at info: any
// library a person tidies does it, and the core takes it in its stride (D100, D363 §8). A run that
// failed stays at warn (TestAgent_ARunOfChunksIsLoggedWithTheFilmItMadeAndHowFast).
func TestAgent_ARunRefusedForAFileThatMovedOnIsLoggedAtInfo(t *testing.T) {
	t.Parallel()
	core, socket := startFakeCore(t)
	clock := clocktest.NewFake(time.Date(2026, 12, 1, 12, 0, 0, 0, time.UTC))
	logs := &testutil.Log{}
	root, _ := startAgentWithWorkers(t, socket, Workers{
		ChunkMaker: pacedChunkMaker{clock: clock, chunkTakes: 600 * time.Millisecond},
	}, func(node *Agent) {
		node.clock = clock
		node.logger = slog.New(slog.NewJSONHandler(logs, nil))
	})
	if err := os.WriteFile(filepath.Join(root.Path(), "film.mkv"), []byte("a film"), 0o600); err != nil {
		t.Fatal(err)
	}
	video := nodeproto.BytesFile{
		RootPath: root.Path(), Path: []byte("film.mkv"), PayloadHash: strings.Repeat("0", 64),
	}
	gone := video
	gone.Path = []byte("renamed-away.mkv")
	for job, each := range map[int64]nodeproto.BytesFile{1: video, 2: gone} {
		core.sendMakeChunks(job, nodeproto.MakeChunks{
			Video: each, StoreDir: "1/chunks-picture/0123456789abcdef", FirstChunk: 0,
			BoundsMs: []int64{0, 2000}, Stream: nodeproto.ChunkStream{Kind: nodeproto.StreamPicture},
		})
		receiveChunksReport(t, core)
		checkLogLine(t, logs.AwaitEvent(t, "chunkRunFailed", fmt.Sprintf(`"jobId":%d,`, job)),
			`"level":"INFO"`, `"state":"refused"`)
	}
}

// A run of a quality tells the core with its report how fast it made its speed window's film, how
// much that was, where its picture was decoded and whether another run went beside it during the
// window; a run of another stream carries none of it (start-quality-by-node-speed.md §3, D572).
func TestAgent_ARunOfAQualityReportsItsSpeedAndWhetherAnotherRunWentBesideIt(t *testing.T) {
	t.Parallel()
	core, socket := startFakeCore(t)
	clock := clocktest.NewFake(time.Date(2026, 11, 27, 12, 0, 0, 0, time.UTC))
	logs := &testutil.Log{}
	root, _ := startAgentWithWorkers(t, socket, Workers{
		ChunkMaker: pacedChunkMaker{clock: clock, chunkTakes: 600 * time.Millisecond},
	}, func(node *Agent) {
		node.clock = clock
		node.logger = slog.New(slog.NewJSONHandler(logs, nil))
		twoEncodes := testCapacity
		twoEncodes.EncodeSlotCount = 2
		node.work = newWorkList(twoEncodes, clock)
	})
	if err := os.WriteFile(filepath.Join(root.Path(), "film.mkv"), []byte("a film"), 0o600); err != nil {
		t.Fatal(err)
	}
	video := nodeproto.BytesFile{
		RootPath: root.Path(), Path: []byte("film.mkv"), PayloadHash: nodetest.PayloadHashHex(t, "a film"),
	}
	run := func(storeDir string, kind nodeproto.ChunkStreamKind) nodeproto.MakeChunks {
		return nodeproto.MakeChunks{
			Video: video, StoreDir: storeDir, FirstChunk: 4, BoundsMs: []int64{8000, 18000, 28000, 38000},
			Stream: nodeproto.ChunkStream{Kind: kind, BitRateKbps: 3000, Height: 720},
		}
	}
	// Three chunks of ten seconds each, the window's half a minute, in 1.8 s: 1666 % of real time.
	core.sendMakeChunks(1, run("1/chunks-q3000k720p-gpu/0123456789abcdef", nodeproto.StreamQuality))
	alone := nodeproto.MakeChunksReport{
		State: nodeproto.RunDone, LastChunk: 6,
		SpeedWindow: nodeproto.SpeedWindow{SpeedPercent: 1666, FilmMadeMs: 30000, DecodedOn: "gpu"},
	}
	if report := receiveChunksReport(t, core); report != alone {
		t.Errorf("a quality's run alone reported %+v; want %+v", report, alone)
	}
	// The progress of the chunk that closed the window carries the same figures, for a run cancelled
	// after it (D573); the chunks before it carry none.
	checkWindowProgress(t, core.progress, 1, 6, alone.SpeedWindow)
	core.sendMakeChunks(2, run("1/chunks-picture/0123456789abcdef", nodeproto.StreamPicture))
	if report := receiveChunksReport(t, core); report != (nodeproto.MakeChunksReport{
		State: nodeproto.RunDone, LastChunk: 6,
	}) {
		t.Errorf("a copied picture's run reported %+v; want no figures", report)
	}
	core.sendMakeChunks(3, run("1/chunks-q8000k1080p-waiting/0123456789abcdef", nodeproto.StreamQuality))
	for {
		if progress := testutil.Receive(t, core.progress, "job 3's first chunk"); progress.JobID == 3 &&
			progress.ChunksMadeThrough != nil {
			break
		}
	}
	core.sendMakeChunks(4, run("1/chunks-q3000k720p/0123456789abcdef", nodeproto.StreamQuality))
	if report := receiveChunksReport(t, core); !report.WasBesideAnotherRun || report.SpeedPercent != 1666 {
		t.Errorf("a quality's run beside another reported %+v; want it beside another, at 1666 %%", report)
	}
	// The node's log says so too, which is how a run the core kept no figure of is explained.
	logs.AwaitEvent(t, "chunkRunFinished", `"jobId":4,`, `"speedWindowWentBesideAnotherRun":true`)
	core.commands <- nodeproto.Command{CommandSeq: 5, JobID: 3, Work: nodeproto.Work{Type: nodeproto.CommandCancel}}
}

// Only a run that makes a picture is another run beside a quality's: every playback has its sound's
// run beside its picture's, and were that counted no run would be a fair measure of its node
// (start-quality-by-node-speed.md §3).
func TestRunStarts_ARunOfSoundIsBesideNoneAndNoneIsBesideIt(t *testing.T) {
	t.Parallel()
	node := &Agent{}
	sound := node.runStarts(t.Context(), nodeproto.StreamSound)
	copied := node.runStarts(t.Context(), nodeproto.StreamSoundCopied)
	quality := node.runStarts(t.Context(), nodeproto.StreamQuality)
	if sound.isBeside() || copied.isBeside() || quality.isBeside() {
		t.Error("a quality's run beside only its sound's runs was said beside another; want each alone")
	}
	sound.ends()
	copied.ends()
	quality.ends()
	first := node.runStarts(t.Context(), nodeproto.StreamQuality)
	if first.isBeside() {
		t.Error("a quality's run alone was said beside another")
	}
	second := node.runStarts(t.Context(), nodeproto.StreamQuality)
	if !first.isBeside() || !second.isBeside() {
		t.Error("two runs of a quality together were not each said beside another")
	}
	first.ends()
	second.ends()
	if later := node.runStarts(t.Context(), nodeproto.StreamQuality); later.isBeside() {
		t.Error("a run started after the others ended was said beside them")
	}
}

// A run stopped, its FFmpeg still ending, is beside no run that starts after it: the core holds a
// node's other work back for a played run's speed window (D572) by stopping it just before the run
// is given, and that run would otherwise start beside what made way for it.
func TestRunStarts_ARunStoppedIsBesideNoneThatStartsAfter(t *testing.T) {
	t.Parallel()
	node := &Agent{}
	stoppedCtx, stop := context.WithCancel(t.Context())
	stopped := node.runsGoing.starts(stoppedCtx)
	defer stopped.ends()
	stop()
	if played := node.runStarts(t.Context(), nodeproto.StreamQuality); played.isBeside() || stopped.isBeside() {
		t.Error("a run started after another was stopped was said beside it; want it alone")
	}
}

// heldChunkMaker makes every chunk of the run in turn, each taking chunkTakes of its clock; a run of a
// store named "...holding..." says each chunk it made on made and waits for a word on next before
// going on, so a test can start another run at a chosen chunk.
type heldChunkMaker struct {
	clock      *clocktest.Fake
	chunkTakes time.Duration
	made       chan int
	next       chan struct{}
}

func (maker heldChunkMaker) Make(
	ctx context.Context, _ execx.Film, command nodeproto.MakeChunks, onChunk func(n int),
) (int, encode.Decoding, error) {
	last := command.FirstChunk + len(command.BoundsMs) - 2
	for chunk := command.FirstChunk; chunk <= last; chunk++ {
		maker.clock.Advance(maker.chunkTakes)
		onChunk(chunk)
		if strings.Contains(command.StoreDir, "holding") {
			maker.made <- chunk
			select {
			case <-maker.next:
			case <-ctx.Done():
				return chunk, "", ctx.Err()
			}
		}
	}
	return last, encode.DecodedOnCPU, nil
}

func (heldChunkMaker) StretchOf(nodeproto.MakeChunks) execx.Stretch { return execx.Stretch{} }

func (heldChunkMaker) DecodingOf(nodeproto.MakeChunks) encode.Decoding { return encode.DecodedOnCPU }

// A run of a quality is measured over its speed window, its first half a minute of film: its report
// carries the window's speed and film, not its whole run's, and another run is beside it only if it
// went during the window. A run that started after the window closed spoils nothing, one that went
// within it does, and a run that never made the window's film carries no figures (D572).
func TestAgent_ARunOfAQualityIsMeasuredOverItsSpeedWindowAlone(t *testing.T) {
	t.Parallel()
	core, socket := startFakeCore(t)
	clock := clocktest.NewFake(time.Date(2026, 11, 28, 12, 0, 0, 0, time.UTC))
	logs := &testutil.Log{}
	maker := heldChunkMaker{
		clock: clock, chunkTakes: 600 * time.Millisecond, made: make(chan int), next: make(chan struct{}),
	}
	var node *Agent
	root, _ := startAgentWithWorkers(t, socket, Workers{ChunkMaker: maker}, func(agent *Agent) {
		node = agent
		agent.clock = clock
		agent.logger = slog.New(slog.NewJSONHandler(logs, nil))
		twoEncodes := testCapacity
		twoEncodes.EncodeSlotCount = 2
		agent.work = newWorkList(twoEncodes, clock)
	})
	if err := os.WriteFile(filepath.Join(root.Path(), "film.mkv"), []byte("a film"), 0o600); err != nil {
		t.Fatal(err)
	}
	video := nodeproto.BytesFile{
		RootPath: root.Path(), Path: []byte("film.mkv"), PayloadHash: nodetest.PayloadHashHex(t, "a film"),
	}
	run := func(storeDir string, boundsMs ...int64) nodeproto.MakeChunks {
		return nodeproto.MakeChunks{
			Video: video, StoreDir: storeDir, BoundsMs: boundsMs,
			Stream: nodeproto.ChunkStream{Kind: nodeproto.StreamQuality, BitRateKbps: 3000, Height: 720},
		}
	}
	madeChunk := func(want int) {
		t.Helper()
		if got := testutil.Receive(t, maker.made, "a held run's chunk"); got != want {
			t.Fatalf("a held run made chunk %d; want %d", got, want)
		}
	}
	// Five chunks of ten seconds each; the third closes the window, half a minute in 1.8 s.
	core.sendMakeChunks(1, run("1/chunks-q3000k720p-holding/0123456789abcdef", 0, 10000, 20000, 30000, 40000, 50000))
	for chunk := range 2 {
		madeChunk(chunk)
		maker.next <- struct{}{}
	}
	madeChunk(2)
	// After the window: a trickplay run, and another quality's run, which is itself beside the first.
	trickplay := node.runsGoing.starts(t.Context())
	core.sendMakeChunks(2, run("1/chunks-q8000k1080p/0123456789abcdef", 0, 10000, 20000, 30000))
	if report := receiveChunksReport(t, core); !report.WasBesideAnotherRun {
		t.Errorf("a run started beside another's reported %+v; want it beside another", report)
	}
	clock.Advance(10 * time.Second)
	trickplay.ends()
	for chunk := 3; chunk <= 4; chunk++ {
		maker.next <- struct{}{}
		madeChunk(chunk)
	}
	maker.next <- struct{}{}
	windowAlone := nodeproto.MakeChunksReport{
		State: nodeproto.RunDone, LastChunk: 4,
		SpeedWindow: nodeproto.SpeedWindow{SpeedPercent: 1666, FilmMadeMs: 30000, DecodedOn: "cpu"},
	}
	if report := receiveChunksReport(t, core); report != windowAlone {
		t.Errorf("a run with others only after its window reported %+v; want its window's %+v", report, windowAlone)
	}
	// The log keeps the whole run's figures beside the window's.
	checkLogLine(t, logs.AwaitEvent(t, "chunkRunFinished", `"jobId":1,`), `"filmMadeMs":50000,`,
		`"wallTimeMs":14800,`, `"speedWindowFilmMs":30000,`, `"speedWindowWallTimeMs":1800,`, `"speedWindowSpeed":16.7`)
	// A trickplay run within the window, even one ended before the window closed, spoils it.
	core.sendMakeChunks(3, run("1/chunks-q3000k720p-holding/0123456789abcdef", 0, 10000, 20000, 30000, 40000))
	madeChunk(0)
	node.runsGoing.starts(t.Context()).ends()
	maker.next <- struct{}{}
	for chunk := 1; chunk <= 3; chunk++ {
		madeChunk(chunk)
		maker.next <- struct{}{}
	}
	if report := receiveChunksReport(t, core); !report.WasBesideAnotherRun || report.SpeedPercent != 1666 {
		t.Errorf("a run with a trickplay run within its window reported %+v; want it beside another", report)
	}
	logs.AwaitEvent(t, "chunkRunFinished", `"jobId":3,`, `"speedWindowWentBesideAnotherRun":true`)
	// Six seconds of film never make the window.
	core.sendMakeChunks(4, run("1/chunks-q3000k720p/0123456789abcdef", 0, 2000, 4000, 6000))
	if report := receiveChunksReport(t, core); report != (nodeproto.MakeChunksReport{
		State: nodeproto.RunDone, LastChunk: 2,
	}) {
		t.Errorf("a run short of its window reported %+v; want no figures", report)
	}
}

// Each run of chunks after a seek opens the same unchanged film; the payload hashes the node shares
// with its byte socket remember its hash, so it is hashed once, not at every run (audit N4).
func TestAgent_RunsOfAnUnchangedFilmHashItOnceInTheHashesTheNodeShares(t *testing.T) {
	t.Parallel()
	core, socket := startFakeCore(t)
	shared := namedfile.NewHashes()
	root, _ := startAgentWithWorkers(t, socket, Workers{ChunkMaker: fakeChunkMaker{}, Hashes: shared})
	if err := os.WriteFile(filepath.Join(root.Path(), "film.mkv"), []byte("a film"), 0o600); err != nil {
		t.Fatal(err)
	}
	video := nodeproto.BytesFile{
		RootPath: root.Path(), Path: []byte("film.mkv"), PayloadHash: nodetest.PayloadHashHex(t, "a film"),
	}
	for job := range int64(3) {
		core.sendMakeChunks(job+1, nodeproto.MakeChunks{
			Video: video, StoreDir: "1/chunks-picture/0123456789abcdef", FirstChunk: int(job),
			BoundsMs: []int64{job * 2000, job*2000 + 2000},
			Stream:   nodeproto.ChunkStream{Kind: nodeproto.StreamPicture},
		})
		if done := receiveChunksReport(t, core); done.State != nodeproto.RunDone {
			t.Fatalf("run %d ended %+v; want done", job+1, done)
		}
	}
	if computed := shared.Computed(); computed != 1 {
		t.Errorf("three runs of one unchanged film computed %d payload hashes; want 1", computed)
	}
}

func (fakeChunkMaker) StretchOf(nodeproto.MakeChunks) execx.Stretch { return execx.Stretch{} }

func (fakeChunkMaker) DecodingOf(nodeproto.MakeChunks) encode.Decoding { return encode.DecodedOnCPU }

func (pacedChunkMaker) StretchOf(nodeproto.MakeChunks) execx.Stretch { return execx.Stretch{} }

func (pacedChunkMaker) DecodingOf(command nodeproto.MakeChunks) encode.Decoding {
	return decodedOnOf(command)
}

// checkWindowProgress reads job's progress until the chunk closing, which must carry the speed window
// want, and each chunk before it none (D573).
func checkWindowProgress(
	t *testing.T, progresses <-chan nodeproto.Progress, job int64, closing int, want nodeproto.SpeedWindow,
) {
	t.Helper()
	for {
		progress := testutil.Receive(t, progresses, "the run's progress")
		if progress.JobID != job || progress.ChunksMadeThrough == nil {
			continue
		}
		made := *progress.ChunksMadeThrough
		if made < closing && progress.SpeedWindow != nil {
			t.Errorf("chunk %d, short of the window, carried %+v; want no figures", made, *progress.SpeedWindow)
		}
		if made == closing {
			if progress.SpeedWindow == nil || *progress.SpeedWindow != want {
				t.Errorf("the chunk that closed the window carried %v; want %+v", progress.SpeedWindow, want)
			}
			return
		}
	}
}

func (releasedChunkMaker) StretchOf(nodeproto.MakeChunks) execx.Stretch { return execx.Stretch{} }

func (releasedChunkMaker) DecodingOf(nodeproto.MakeChunks) encode.Decoding {
	return encode.DecodedOnCPU
}

// tracingChunkMaker makes its run's one chunk telling the run's trace each milestone 100 ms of clock
// apart, as FFmpeg's run would: started, its film opened, two reads of 300 bytes, its raw file made,
// written, a third read after the output, a progress report, the raw file listed, then the chunk.
type tracingChunkMaker struct {
	clock *clocktest.Fake
}

func (maker tracingChunkMaker) Make(
	ctx context.Context, _ execx.Film, command nodeproto.MakeChunks, onChunk func(n int),
) (int, encode.Decoding, error) {
	trace := chunks.TraceOf(ctx)
	step := func(milestone func()) {
		maker.clock.Advance(100 * time.Millisecond)
		milestone()
	}
	trace.Shaped(chunks.Shape{
		Encoder: encode.EncoderX264, Decoding: encode.DecodedOnCPU, SeekMs: 7_500, IsSeeking: true,
	})
	step(trace.Run.Started)
	step(trace.Run.FilmOpened)
	trace.Run.FilmServed(300)
	trace.Run.FilmServed(300)
	step(trace.OutputOpened)
	step(trace.OutputWritten)
	trace.Run.FilmServed(300)
	step(func() { trace.Progressed(execx.Progress{}) })
	step(func() { trace.Progressed(execx.Progress{Position: time.Second, FrameCount: 24}) })
	step(trace.RawListed)
	step(trace.OutputOpened)
	step(func() { onChunk(command.FirstChunk) })
	return command.FirstChunk, encode.DecodedOnCPU, nil
}

// A run of chunks' line says where its time to the first chunk went, each moment the first time its
// trace was told it, in ms from the run's start: its FFmpeg started, its film opened, its raw file made
// and first written, its first progress with a frame made, its raw file listed; the reads served before
// the first output; the film its first chunk spans; and its encoder and seek.
func TestAgent_ARunOfChunksIsLoggedWithWhereItsTimeToTheFirstChunkWent(t *testing.T) {
	t.Parallel()
	core, socket := startFakeCore(t)
	clock := clocktest.NewFake(time.Date(2026, 12, 6, 12, 0, 0, 0, time.UTC))
	logs := &testutil.Log{}
	root, _ := startAgentWithWorkers(t, socket, Workers{
		Scanner: fakeScanner{}, Artworker: fakeArtworker{}, Subtitler: fakeSubtitler{},
		ThroughReader: fakeThroughReader{}, ChunkMaker: tracingChunkMaker{clock: clock},
	}, func(node *Agent) {
		node.clock = clock
		node.logger = slog.New(slog.NewJSONHandler(logs, nil))
	})
	if err := os.WriteFile(filepath.Join(root.Path(), "film.mkv"), []byte("a film"), 0o600); err != nil {
		t.Fatal(err)
	}
	core.sendMakeChunks(1, nodeproto.MakeChunks{
		Video: nodeproto.BytesFile{
			RootPath: root.Path(), Path: []byte("film.mkv"), PayloadHash: nodetest.PayloadHashHex(t, "a film"),
		},
		StoreDir: "1/chunks-q/0123456789abcdef", FirstChunk: 4, BoundsMs: []int64{8000, 9500},
		Stream: nodeproto.ChunkStream{Kind: nodeproto.StreamQuality},
	})
	receiveChunksReport(t, core)
	checkLogLine(t, logs.AwaitEvent(t, "chunkRunFinished"), `"firstChunkAfterMs":900,`,
		`"ffmpegStartedAfterMs":100,`, `"inputOpenedAfterMs":200,`, `"outputOpenedAfterMs":300,`,
		`"firstOutputAfterMs":400,`, `"firstFrameAfterMs":600,`, `"firstRawListedAfterMs":700,`,
		`"readsBeforeFirstOutput":2,`, `"readBytesBeforeFirstOutput":600,`, `"firstChunkFilmMs":1500,`,
		`"encoder":"x264",`, `"seekMs":7500`)
}

func (tracingChunkMaker) StretchOf(nodeproto.MakeChunks) execx.Stretch { return execx.Stretch{} }

func (tracingChunkMaker) DecodingOf(nodeproto.MakeChunks) encode.Decoding { return encode.DecodedOnCPU }

// A run the card refused an encode session, its sessions all open, which the maker could not make
// again by x264, ends busy, keeping the chunks it made, and is logged at info: the card is busy, not
// broken, and the core neither counts it as FFmpeg failing on the film nor gives the chunk up for it
// (D667). Any other failure of FFmpeg's is still the film's, and warned of.
func TestChunksRunEnd_ARunTheCardRefusedASessionEndsBusyKeepingWhatItMade(t *testing.T) {
	t.Parallel()
	refused := &execx.RunError{
		Tool: execx.FFmpeg, ExitStatus: 1, Err: errors.New("exit status 1"),
		StderrTail: "[h264_nvenc @ 0x5] OpenEncodeSessionEx failed: incompatible client key (21): (no details)",
	}
	busy := chunksRunEnd(7, fmt.Errorf("make chunks: %w", refused))
	if busy.State != nodeproto.RunRefused || busy.RefusalCode != nodeproto.RefusedBusy || busy.LastChunk != 7 ||
		!strings.Contains(busy.Refusal, "OpenEncodeSessionEx") || busy.Failure != "" {
		t.Errorf("a run the card refused ended %+v; want refused busy through chunk 7, in FFmpeg's words", busy)
	}
	if level := unfinishedRunLevel(busy); level != slog.LevelInfo {
		t.Errorf("a run the card refused is logged at %v; want info", level)
	}
	failing := &execx.RunError{
		Tool: execx.FFmpeg, ExitStatus: 1, Err: errors.New("exit status 1"), StderrTail: "Invalid data",
	}
	failed := chunksRunEnd(-1, failing)
	if failed.State != nodeproto.RunFailed || failed.RefusalCode != "" || unfinishedRunLevel(failed) != slog.LevelWarn {
		t.Errorf("a run FFmpeg failed on ended %+v, logged at %v; want failed, warned of", failed,
			unfinishedRunLevel(failed))
	}
}

func (stopWatchingChunkMaker) StretchOf(nodeproto.MakeChunks) execx.Stretch { return execx.Stretch{} }

func (stopWatchingChunkMaker) DecodingOf(nodeproto.MakeChunks) encode.Decoding {
	return encode.DecodedOnCPU
}
