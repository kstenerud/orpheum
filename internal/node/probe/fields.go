// SPDX-License-Identifier: AGPL-3.0-or-later

package probe

import (
	"context"
	"slices"
	"strconv"
	"strings"

	"github.com/kstenerud/orpheum/internal/node/execx"
	"github.com/kstenerud/orpheum/internal/nodeproto"
)

// fieldPlaces is how many places along a film the probe decodes a few pictures at, to learn whether
// any is coded as interlaced fields where its stream says it is progressive (the 12-13 batch's item 3,
// plans/navigation-and-widgets-answers-2026-10-27.md): each place is the middle of one of as many
// equal parts of the film, so a film that turns interlaced for a fifth of it is found. Measured on
// generated 1080p films: design/research/interlaced-sampling-2026-12-11.md.
const fieldPlaces = 5

// fieldPicturesEach is how many of the picture's packets the probe reads at each place, from the
// keyframe before it: a few, as a picture coded as fields says so on each of its frames.
const fieldPicturesEach = 3

// fieldSample is what ffprobe says of each picture it decodes at the places sampled: whether it is
// coded as interlaced fields, and whether its top field comes first. Its keys are ffprobe's.
type fieldSample struct {
	Frames []struct {
		IsInterlaced    int `json:"interlaced_frame"`
		IsTopFieldFirst int `json:"top_field_first"`
	} `json:"frames"`
}

// fieldArguments are ffprobe's, for film, read as its Input names it: each picture of the stream
// streamIndex decoded at fieldPlaces places evenly along the film's lengthMs from its start, startMs,
// in the file's own time, fieldPicturesEach at each, said as coded as interlaced fields or not and its
// field order; from the film's start alone where its length is not known.
func fieldArguments(film execx.Film, streamIndex int, startMs, lengthMs int64) []string {
	intervals := []string{"%+#" + strconv.Itoa(fieldPicturesEach)}
	if lengthMs > 0 {
		intervals = intervals[:0]
		for place := range int64(fieldPlaces) {
			atMs := startMs + lengthMs*(2*place+1)/(2*fieldPlaces)
			intervals = append(intervals,
				strconv.FormatFloat(float64(atMs)/1000, 'f', 3, 64)+"%+#"+strconv.Itoa(fieldPicturesEach))
		}
	}
	return slices.Concat([]string{
		"-v", "error", "-print_format", "json", "-select_streams", strconv.Itoa(streamIndex),
		"-show_entries", "frame=interlaced_frame,top_field_first", readIntervals, strings.Join(intervals, ","),
	}, film.Input())
}

// withFieldsSampled is record with its picture, the first not an attached cover, said to be coded as
// interlaced fields where its stream says progressive yet a picture decoded at one of the places sampled
// is coded so, its field order that picture's: tt where its top field comes first, else bb. A picture is
// interlaced where its stream says so or any sample is, and a film of both kinds is converted whole
// (D645). A picture its stream already says is interlaced is not sampled, and a run that fails, or
// says nothing, leaves the record as it is: the probe never fails for it.
func (prober *Prober) withFieldsSampled(
	ctx context.Context, film execx.Film, raw rawOutput, record nodeproto.Probe,
) nodeproto.Probe {
	position := slices.IndexFunc(record.Streams, nodeproto.ProbeStream.IsPicture)
	if position < 0 || position >= len(raw.Streams) || record.Streams[position].Video.IsInterlaced() {
		return record
	}
	arguments := fieldArguments(film, raw.Streams[position].Index,
		signedSecondsAsMs(raw.Format.StartTime), record.Format.DurationMs)
	output, err := prober.runner.RunOnFilm(ctx, execx.FFprobe, film, arguments, maxOutputBytes)
	if err != nil {
		return record
	}
	var sample fieldSample
	if ffprobeOutput.Unmarshal(output, &sample) != nil {
		return record
	}
	for _, frame := range sample.Frames {
		if frame.IsInterlaced == 0 {
			continue
		}
		record.Streams[position].Video.FieldOrder = nodeproto.FieldOrderBottomFirst
		if frame.IsTopFieldFirst != 0 {
			record.Streams[position].Video.FieldOrder = nodeproto.FieldOrderTopFirst
		}
		break
	}
	return record
}
