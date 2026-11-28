// SPDX-License-Identifier: AGPL-3.0-or-later

package probe

import (
	"context"
	"math"
	"slices"
	"strconv"

	"github.com/kstenerud/orpheum/internal/node/execx"
	"github.com/kstenerud/orpheum/internal/nodeproto"
)

// firstTailMs is how much of a file's end, before its declared length, the probe first lists the
// packets of, to find where each picture and sound really ends (D578): a seek lands on the keyframe
// before it, so a few seconds of a film are read, and the tracks of nearly every file end there.
const firstTailMs = 5_000

// tailGrowth is how many times longer each next tail is than the one before, while a track has no
// packet in it: one that ends earlier than its film, file 18306's picture 20.4 s before its sound, or a
// file whose declared length is longer than its data, which a seek past the data finds nothing of in an
// MP4 and the last of in a Matroska file. The last tail is the whole file.
const tailGrowth = 4

// mostPastDeclaredMs is how far past the container's declared length a packet may end and still be
// taken for data: one ending later carries a broken time, which would make a film hours long.
const mostPastDeclaredMs = 10 * 60_000

// mostTracksMeasured bounds how many of a file's tracks the probe measures the end of: a file of
// hundreds is hostile or broken, and its tracks past these are left unmeasured.
const mostTracksMeasured = 32

// tailArguments are ffprobe's, for film, read as its Input names it: the stream and the time and
// length of every packet from fromMs, the file's own time, to its end; from its start for fromMs 0,
// unsought.
func tailArguments(film execx.Film, fromMs int64) []string {
	arguments := listingPackets("json=compact=1")
	if fromMs > 0 {
		arguments = append(arguments, "-read_intervals", strconv.FormatFloat(float64(fromMs)/1000, 'f', 3, 64)+"%")
	}
	return append(arguments, film.Input()...)
}

// withDataEnds is record with where each of its pictures (not an attached cover) and sounds really
// ends (nodeproto.ProbeStream.DataEndMs), measured from the packets at the file's end, the tail grown
// while a track has none in it, and the film's length the latest of those ends, a sound's less its
// first packet's stretch, as it plays (D578). A file no track's end can be measured of, a run that
// fails among them, keeps its container's length: the probe never fails for it.
func (prober *Prober) withDataEnds(
	ctx context.Context, film execx.Film, raw rawOutput, record nodeproto.Probe,
) nodeproto.Probe {
	measured := measuredTracks(raw, record)
	declaredMs := record.Format.DurationMs
	if len(measured) == 0 || declaredMs <= 0 {
		return record
	}
	startMs := signedSecondsAsMs(raw.Format.StartTime)
	var ends map[int]int64
	for tailMs := int64(firstTailMs); ; tailMs *= tailGrowth {
		fromMs := max(0, startMs+declaredMs-tailMs)
		output, err := prober.runner.RunOnFilm(ctx, execx.FFprobe, film, tailArguments(film, fromMs), maxOutputBytes)
		if err != nil {
			return record
		}
		tail, err := parseRaw(output)
		if err != nil {
			return record
		}
		ends = tail.packetEndsMs(raw, startMs, declaredMs)
		if fromMs == 0 || len(ends) == len(measured) {
			break
		}
	}
	return withFilmLength(record, measured, ends)
}

// measuredTracks are the positions, in record's streams, of the pictures, not an attached cover, and
// the sounds whose end the probe measures, at most mostTracksMeasured.
func measuredTracks(raw rawOutput, record nodeproto.Probe) []int {
	var measured []int
	for position, stream := range record.Streams {
		isPicture := stream.Kind == videoKind && !slices.Contains(stream.Disposition, "attached_pic")
		isMeasured := isPicture || stream.Kind == audioKind
		if isMeasured && position < len(raw.Streams) && len(measured) < mostTracksMeasured {
			measured = append(measured, position)
		}
	}
	return measured
}

// packetEndsMs are, by the position in described's streams of each stream a packet of raw, the tail, is
// of, where
// its last packet ends in the film's time, its time less the file's start, startMs: its shown time, or
// its decode time where it has none, plus its length. A packet ending more than mostPastDeclaredMs past
// the declared length, declaredMs, is taken for a broken time, not data.
func (raw rawOutput) packetEndsMs(described rawOutput, startMs, declaredMs int64) map[int]int64 {
	ends := map[int]int64{}
	for _, packet := range raw.Packets {
		position := slices.IndexFunc(described.Streams, func(stream rawStream) bool {
			return stream.Index == packet.StreamIndex
		})
		shownAt := packet.Pts
		if shownAt == nil {
			shownAt = packet.Dts
		}
		if position < 0 || shownAt == nil {
			continue
		}
		ticks := *shownAt
		if packet.Duration != nil && *packet.Duration > 0 {
			ticks += *packet.Duration
		}
		endMs, isKnown := described.Streams[position].ticksAsMs(ticks)
		endMs -= startMs
		if !isKnown || endMs <= 0 || endMs > declaredMs+mostPastDeclaredMs {
			continue
		}
		ends[position] = max(ends[position], endMs)
	}
	return ends
}

// withFilmLength is record with each measured track's end, of ends, said, and the film's length the
// latest of them, a sound's less its first packet's stretch (D534 §1), where any was found.
func withFilmLength(record nodeproto.Probe, measured []int, ends map[int]int64) nodeproto.Probe {
	var lengthMs int64
	for _, position := range measured {
		endMs, isFound := ends[position]
		if !isFound {
			continue
		}
		stream := &record.Streams[position]
		stream.DataEndMs = endMs
		lengthMs = max(lengthMs, endMs-stream.Audio.FirstPacketStretchMs)
	}
	if lengthMs > 0 {
		record.Format.DurationMs = lengthMs
	}
	return record
}

// signedSecondsAsMs is a time in seconds ("-0.021333") in milliseconds, rounded; zero for none or
// nonsense.
func signedSecondsAsMs(seconds string) int64 {
	value, err := strconv.ParseFloat(seconds, 64)
	if err != nil || math.IsNaN(value) || math.Abs(value) > math.MaxInt64/4000 {
		return 0
	}
	return int64(math.Round(value * 1000))
}
