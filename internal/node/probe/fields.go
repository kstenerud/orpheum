// SPDX-License-Identifier: AGPL-3.0-or-later

package probe

import (
	"context"
	"errors"
	"fmt"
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
	if lengthMs <= 0 {
		return fieldArgumentsAt(film, streamIndex, []string{"%+#" + strconv.Itoa(fieldPicturesEach)})
	}
	intervals := make([]string, 0, fieldPlaces)
	for place := range int64(fieldPlaces) {
		intervals = append(intervals, fieldInterval(startMs+lengthMs*(2*place+1)/(2*fieldPlaces)))
	}
	return fieldArgumentsAt(film, streamIndex, intervals)
}

// fieldInterval is ffprobe's read interval of fieldPicturesEach packets from atMs, in the file's own
// time.
func fieldInterval(atMs int64) string {
	return strconv.FormatFloat(float64(atMs)/1000, 'f', 3, 64) + "%+#" + strconv.Itoa(fieldPicturesEach)
}

// fieldArgumentsAt are ffprobe's, for film, that say of each picture of the stream streamIndex it
// decodes in intervals whether it is coded as interlaced fields and its field order.
func fieldArgumentsAt(film execx.Film, streamIndex int, intervals []string) []string {
	return slices.Concat(jsonEntries("frame=interlaced_frame,top_field_first"), []string{
		"-select_streams", strconv.Itoa(streamIndex), readIntervals, strings.Join(intervals, ","),
	}, film.Input())
}

// jsonEntries are ffprobe's arguments that print, as JSON, the entries named, and only errors.
func jsonEntries(entries string) []string {
	return []string{"-v", "error", "-print_format", "json", "-show_entries", entries}
}

// fieldOrderOf is the field order of the first picture of sample coded as interlaced fields: tt where
// its top field comes first, else bb; none where no picture is coded so.
func fieldOrderOf(sample fieldSample) string {
	for _, frame := range sample.Frames {
		if frame.IsInterlaced == 0 {
			continue
		}
		if frame.IsTopFieldFirst != 0 {
			return nodeproto.FieldOrderTopFirst
		}
		return nodeproto.FieldOrderBottomFirst
	}
	return ""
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
	if fieldOrder := fieldOrderOf(sample); fieldOrder != "" {
		record.Streams[position].Video.FieldOrder = fieldOrder
	}
	return record
}

// SampleFieldsAt is the scan's sampling of a picture's fields (withFieldsSampled) at one place, atMs
// of the film from its start, for a play that drops a copied picture's frames there (D676): the field
// order of the first picture of the stream streamIndex, decoded from the keyframe before atMs, that is
// coded as interlaced fields, fieldPicturesEach read; none where none is. One run reads the film's
// start, as the place is in the file's own time, and a second the pictures. A run that fails, or
// decodes no picture there, is an error.
func (prober *Prober) SampleFieldsAt(
	ctx context.Context, film execx.Film, streamIndex int, atMs int64,
) (string, error) {
	ctx, cancel := context.WithTimeout(ctx, prober.timeout)
	defer cancel()
	startArguments := slices.Concat(jsonEntries("format=start_time"), film.Input())
	output, err := prober.runner.RunOnFilm(ctx, execx.FFprobe, film, startArguments, maxOutputBytes)
	if err != nil {
		return "", fmt.Errorf("read the film's start: %w", err)
	}
	var raw rawOutput
	if err = ffprobeOutput.Unmarshal(output, &raw); err != nil {
		return "", fmt.Errorf("read the film's start: %w", err)
	}
	arguments := fieldArgumentsAt(film, streamIndex,
		[]string{fieldInterval(signedSecondsAsMs(raw.Format.StartTime) + max(atMs, 0))})
	output, err = prober.runner.RunOnFilm(ctx, execx.FFprobe, film, arguments, maxOutputBytes)
	if err != nil {
		return "", fmt.Errorf("sample the picture's fields: %w", err)
	}
	var sample fieldSample
	if err := ffprobeOutput.Unmarshal(output, &sample); err != nil {
		return "", fmt.Errorf("sample the picture's fields: %w", err)
	}
	if len(sample.Frames) == 0 {
		return "", fmt.Errorf("sample the picture's fields: %w", ErrNoPictureSampled)
	}
	return fieldOrderOf(sample), nil
}

// ErrNoPictureSampled is a sample of a picture's fields that decoded no picture where it was asked.
var ErrNoPictureSampled = errors.New("no picture was decoded at the place")
