// SPDX-License-Identifier: AGPL-3.0-or-later

package probe

import (
	"context"
	"fmt"
	"path/filepath"
	"slices"
	"strconv"
	"time"

	"github.com/kstenerud/orpheum/internal/node/execx"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/pkg/strictjson"
)

// ffprobeOutput reads ffprobe's JSON, which another program writes: anything JSON allows, and a key
// said twice keeps its first value, as ffprobe itself shows it (FFmpeg's av_dict_get gives the first
// of a name's entries; its ASF reader gives WM/EncodingSettings and WM/Tool both as encoder). D458.
const ffprobeOutput = strictjson.FirstWins

// maxOutputBytes bounds what ffprobe may write for one file. Real output is tens of kilobytes; a
// file that makes ffprobe say more is hostile or broken, and is refused.
const maxOutputBytes = 16 << 20

// Prober runs ffprobe on one file at a time, through execx.
type Prober struct {
	runner *execx.Runner
	// runs are the probe's ffprobe runs: the runner's, or a recording or a replay of them (kept.go).
	runs    filmRunner
	timeout time.Duration
}

// NewProber returns a prober that gives each file at most timeout.
func NewProber(runner *execx.Runner, timeout time.Duration) *Prober {
	return &Prober{runner: runner, runs: runner, timeout: timeout}
}

// packetsRead is how many of the file's first packets, of every stream together, ffprobe lists, by
// which the node judges whether a picture's display times need rebuilding (needsRetiming) and whether
// a sound's first packet alone lasts seconds (firstPacketStretchMs). They are read already, as ffprobe
// finds the file's streams, so listing them costs no further read.
const packetsRead = 200

// readIntervals is ffprobe's option naming the stretches of the file it reads, each run's own.
const readIntervals = "-read_intervals"

// arguments are ffprobe's, for film, read as its Input names it: the container, its streams and
// chapters, and the times and lengths of its first packetsRead packets.
func arguments(film execx.Film) []string {
	return slices.Concat(listingPackets("json"), []string{
		"-show_format", "-show_streams", "-show_chapters", readIntervals, "%+#" + strconv.Itoa(packetsRead),
	}, film.Input())
}

// listingPackets are the arguments every ffprobe run of the probe starts with: errors alone said, its
// output in format, and each packet's stream, times and length listed.
func listingPackets(format string) []string {
	return []string{"-v", "error", "-print_format", format, "-show_entries", "packet=stream_index,pts,dts,duration"}
}

// Probe returns what is inside film, a file at an absolute path: read by that path, or streamed
// through the node (D330). A sound whose first packet, among the file's first, lasts seconds is judged
// by its own first packets, listed alone, where the file's first hold too few of them
// (withSoundsListedAlone). The film's length is where its picture's or its sound's data really ends,
// the later, read from the packets at the file's end (withDataEnds, D578); a disc's title keeps its
// own. A picture its stream says is progressive is interlaced where a few of its pictures decoded at
// places along the film are coded as interlaced fields (withFieldsSampled); a disc's title is not
// sampled.
func (prober *Prober) Probe(ctx context.Context, film execx.Film) (nodeproto.Probe, error) {
	if !filepath.IsAbs(film.Path) {
		return nodeproto.Probe{}, fmt.Errorf("probe needs an absolute path, not %q", film.Path)
	}
	ctx, cancel := context.WithTimeout(ctx, prober.timeout)
	defer cancel()
	output, err := prober.runs.RunOnFilm(ctx, execx.FFprobe, film, arguments(film), maxOutputBytes)
	if err != nil {
		return nodeproto.Probe{}, fmt.Errorf("probe %s: %w", film.Path, err)
	}
	raw, err := parseRaw(output)
	if err != nil {
		return nodeproto.Probe{}, err
	}
	var record nodeproto.Probe
	if film.Disc != nil {
		record, err = raw.toDiscProbe(*film.Disc)
	} else {
		record, err = raw.toProbe()
	}
	if err != nil {
		return nodeproto.Probe{}, err
	}
	record, err = prober.withSoundsListedAlone(ctx, film, raw, record)
	if err != nil || film.Disc != nil {
		return record, err
	}
	record = prober.withDataEnds(ctx, film, raw, record)
	return prober.withFieldsSampled(ctx, film, raw, record), nil
}

// Parse turns ffprobe's JSON into the bounded probe record.
func Parse(output []byte) (nodeproto.Probe, error) {
	raw, err := parseRaw(output)
	if err != nil {
		return nodeproto.Probe{}, err
	}
	return raw.toProbe()
}

// parseRaw reads ffprobe's JSON as it wrote it.
func parseRaw(output []byte) (rawOutput, error) {
	var raw rawOutput
	if err := ffprobeOutput.Unmarshal(output, &raw); err != nil {
		return rawOutput{}, fmt.Errorf("ffprobe's output is not the JSON it promised: %w", err)
	}
	return raw, nil
}
