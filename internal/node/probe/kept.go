// SPDX-License-Identifier: AGPL-3.0-or-later

package probe

import (
	"bufio"
	"bytes"
	"compress/gzip"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"slices"
	"strings"
	"sync"

	"github.com/kstenerud/orpheum/internal/node/execx"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/pkg/strictjson"
)

// A probe keeps ffprobe's raw output, every run it made of the file, compressed, which the core keeps
// beside the parsed probe (D868 §2). A change to how the output is parsed reads the kept output again
// (Reparse) and never the file; only a change to how ffprobe runs, a run the kept output lacks, reads
// the file. A run that failed is not kept, so a failure is never replayed in place of a reading.

// filmRunner runs a tool over a film: execx.Runner, or a recording or a replay of its runs.
type filmRunner interface {
	RunOnFilm(ctx context.Context, tool execx.Tool, film execx.Film, arguments []string, stdoutLimitBytes int) (
		[]byte, error)
}

// maxKeptOutputBytes bounds the kept output a replay unpacks: every run's at most maxOutputBytes, and
// a probe makes a handful.
const maxKeptOutputBytes = 8 * maxOutputBytes

// errNotKept is a run the kept output does not hold: what the probe asks of ffprobe changed since it
// was kept, so the file is read (D868 §2).
var errNotKept = errors.New("a run of ffprobe the kept output does not hold")

// keptRun is one ffprobe run of a probe: its arguments, the film's input left out, and how many bytes
// it wrote, which follow the runs' header in the kept output in their order.
type keptRun struct {
	Arguments   []string `json:"arguments"`
	OutputBytes int      `json:"output_bytes"`
}

// keptHeader heads the kept output: whether it is of a disc's title, which a replay cannot read
// again, as the title is read from the disc's own records, and the runs.
type keptHeader struct {
	IsDisc bool      `json:"is_disc,omitempty"`
	Runs   []keptRun `json:"runs"`
}

// ProbeKeepingOutput probes film as Probe does, and says what ffprobe wrote of it, compressed, for the
// core to keep (D868 §2).
func (prober *Prober) ProbeKeepingOutput(ctx context.Context, film execx.Film) (nodeproto.Probe, []byte, error) {
	recording := &recordingRunner{inner: prober.runs, header: keptHeader{IsDisc: film.Disc != nil}}
	recorder := *prober
	recorder.runs = recording
	probed, err := recorder.Probe(ctx, film)
	if err != nil {
		return nodeproto.Probe{}, nil, err
	}
	kept, err := recording.kept()
	if err != nil {
		return nodeproto.Probe{}, nil, err
	}
	return probed, kept, nil
}

// Reparse reads the probe again from output a probe kept (ProbeKeepingOutput), reading no file, and
// says whether it could: not where the probe asks ffprobe a run the output lacks, or the output is a
// disc title's (D868 §2). Output that cannot be unpacked is an error.
func (prober *Prober) Reparse(ctx context.Context, output []byte) (nodeproto.Probe, bool, error) {
	replay, err := replayOf(output)
	if err != nil {
		return nodeproto.Probe{}, false, err
	}
	if replay.header.IsDisc {
		return nodeproto.Probe{}, false, nil
	}
	replayer := *prober
	replayer.runs = replay
	probed, err := replayer.Probe(ctx, execx.Film{Path: replayedPath})
	if replay.missed() || errors.Is(err, errNotKept) {
		return nodeproto.Probe{}, false, nil
	}
	if err != nil {
		return nodeproto.Probe{}, false, err
	}
	return probed, true, nil
}

// replayedPath names the film a replay reads: none, as the runs are kept, but Probe asks a path.
const replayedPath = "/kept-output"

// withoutInput is a run's arguments with the film's input, which ends them, left out: what names a
// run in the kept output, the same whether the film was read by path or streamed.
func withoutInput(film execx.Film, arguments []string) []string {
	input := film.Input()
	if len(arguments) >= len(input) && slices.Equal(arguments[len(arguments)-len(input):], input) {
		return arguments[:len(arguments)-len(input)]
	}
	return arguments
}

// recordingRunner runs each of a probe's runs, and keeps what each that succeeded wrote.
type recordingRunner struct {
	inner   filmRunner
	mutex   sync.Mutex
	header  keptHeader
	outputs [][]byte
}

// RunOnFilm runs the tool and keeps what it wrote, unless it failed.
func (recording *recordingRunner) RunOnFilm(
	ctx context.Context, tool execx.Tool, film execx.Film, arguments []string, stdoutLimitBytes int,
) ([]byte, error) {
	output, err := recording.inner.RunOnFilm(ctx, tool, film, arguments, stdoutLimitBytes)
	if err != nil {
		return output, err //nolint:wrapcheck // the inner runner's own error, passed through
	}
	recording.mutex.Lock()
	defer recording.mutex.Unlock()
	recording.header.Runs = append(recording.header.Runs, keptRun{
		Arguments: slices.Clone(withoutInput(film, arguments)), OutputBytes: len(output),
	})
	recording.outputs = append(recording.outputs, output)
	return output, nil
}

// kept is the runs' output, compressed: the header as a line of JSON, then each run's bytes.
func (recording *recordingRunner) kept() ([]byte, error) {
	recording.mutex.Lock()
	defer recording.mutex.Unlock()
	header, err := json.Marshal(recording.header)
	if err != nil {
		return nil, fmt.Errorf("write the kept output's header: %w", err)
	}
	var compressed bytes.Buffer
	writer, err := gzip.NewWriterLevel(&compressed, gzip.BestCompression)
	if err != nil {
		return nil, fmt.Errorf("compress the kept output: %w", err)
	}
	for _, part := range slices.Concat([][]byte{header, []byte("\n")}, recording.outputs) {
		if _, err := writer.Write(part); err != nil {
			return nil, fmt.Errorf("compress the kept output: %w", err)
		}
	}
	if err := writer.Close(); err != nil {
		return nil, fmt.Errorf("compress the kept output: %w", err)
	}
	return compressed.Bytes(), nil
}

// replayingRunner answers each run from kept output, and notes a run it does not hold.
type replayingRunner struct {
	header  keptHeader
	outputs map[string][]byte
	mutex   sync.Mutex
	isMiss  bool
}

// replayOf unpacks kept output for a replay.
func replayOf(output []byte) (*replayingRunner, error) {
	reader, err := gzip.NewReader(bytes.NewReader(output))
	if err != nil {
		return nil, fmt.Errorf("unpack the kept output: %w", err)
	}
	unpacked, err := io.ReadAll(io.LimitReader(reader, maxKeptOutputBytes+1))
	if err != nil {
		return nil, fmt.Errorf("unpack the kept output: %w", err)
	}
	if len(unpacked) > maxKeptOutputBytes {
		return nil, fmt.Errorf("the kept output unpacks past %d bytes", maxKeptOutputBytes)
	}
	line, err := bufio.NewReader(bytes.NewReader(unpacked)).ReadBytes('\n')
	if err != nil {
		return nil, fmt.Errorf("read the kept output's header: %w", err)
	}
	replay := &replayingRunner{outputs: map[string][]byte{}}
	if err := strictjson.Unmarshal(line, &replay.header); err != nil {
		return nil, fmt.Errorf("read the kept output's header: %w", err)
	}
	rest := unpacked[len(line):]
	for _, run := range replay.header.Runs {
		if run.OutputBytes < 0 || run.OutputBytes > len(rest) {
			return nil, errors.New("the kept output is shorter than its header says")
		}
		replay.outputs[runKey(run.Arguments)] = rest[:run.OutputBytes]
		rest = rest[run.OutputBytes:]
	}
	return replay, nil
}

// runKey names a run by its arguments.
func runKey(arguments []string) string { return strings.Join(arguments, "\x00") }

// RunOnFilm answers the run from the kept output, or errNotKept.
func (replay *replayingRunner) RunOnFilm(
	_ context.Context, _ execx.Tool, film execx.Film, arguments []string, _ int,
) ([]byte, error) {
	output, isKept := replay.outputs[runKey(withoutInput(film, arguments))]
	if !isKept {
		replay.mutex.Lock()
		defer replay.mutex.Unlock()
		replay.isMiss = true
		return nil, errNotKept
	}
	return slices.Clone(output), nil
}

// missed is whether the probe asked a run the kept output does not hold.
func (replay *replayingRunner) missed() bool {
	replay.mutex.Lock()
	defer replay.mutex.Unlock()
	return replay.isMiss
}
