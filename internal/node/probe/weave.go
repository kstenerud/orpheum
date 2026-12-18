// SPDX-License-Identifier: AGPL-3.0-or-later

package probe

import (
	"context"
	"fmt"
	"regexp"
	"strconv"
	"time"

	"github.com/kstenerud/orpheum/internal/node/confine"
	"github.com/kstenerud/orpheum/internal/node/execx"
	"github.com/kstenerud/orpheum/internal/nodeproto"
)

// lookPicturesEach is how many pictures a look at the pixels decodes at each of its places (D721):
// FFmpeg's idet judges each picture by the ones around it, and fifty, two seconds of a European
// broadcast, found a woven film's every picture and a telecined film's repeated fields in
// design/research/interlaced-sampling-2026-12-11.md §2.
const lookPicturesEach = 50

// wovenShareDivisor and telecinedShareDivisor are the shares of a place's pictures idet must find
// woven, or with a repeated field, for the film to be woven or telecined (D721): more than one half
// woven, and repeated fields at least one fifth, telecine's two repeated fields in every five pictures
// being two fifths, and progressive pictures having none in the research's measurements.
const (
	wovenShareDivisor     = 2
	telecinedShareDivisor = 5
)

// lookStartGrace is how long a look's position may take to first move (execx.Watch): opening the
// video on a network mount and seeking to its place.
const lookStartGrace = 2 * time.Minute

// lookStallWindow is how long a look's position may stand still: as a read-through's, it outlasts an
// NFS client's retries.
const lookStallWindow = 3 * time.Minute

// lookExpected is how long a look at one place is expected to take, of which its deadline is a
// multiple (execx.DeadlineFor): decoding fifty pictures takes seconds even of 4K.
const lookExpected = time.Minute

// LookRunsIdle is whether a look at a picture's pixels starts in the idle scheduling class
// (execx.WatchedRun.IsIdle), as every one does: a background check no one waits for (D721). The
// node's work list reads it too, to keep a device's last free reader from it (D750 §2).
const LookRunsIdle = true

// maxLookLogBytes is how much of the end of FFmpeg's log a look keeps: idet writes its summary there
// as it ends.
const maxLookLogBytes = 16 << 10

// The lines of idet's summary a look reads. Each count is a number of pictures.
var (
	repeatedFields = regexp.MustCompile(`Repeated Fields: Neither:\s*(\d+)\s+Top:\s*(\d+)\s+Bottom:\s*(\d+)`)
	multiFrame     = regexp.MustCompile(
		`Multi frame detection: TFF:\s*(\d+)\s+BFF:\s*(\d+)\s+Progressive:\s*(\d+)\s+Undetermined:\s*(\d+)`)
)

// placeLook is what idet found at one place: how many pictures it judged, how many it found woven
// top field first and bottom field first, and how many had a field repeated.
type placeLook struct {
	pictures, topFirst, bottomFirst, repeated int
}

// isWoven is whether more than half the place's pictures are woven, either way.
func (place placeLook) isWoven() bool {
	return place.pictures > 0 && (place.topFirst+place.bottomFirst)*wovenShareDivisor > place.pictures
}

// isTelecined is whether at least a fifth of the place's pictures had a field repeated.
func (place placeLook) isTelecined() bool {
	return place.pictures > 0 && place.repeated*telecinedShareDivisor >= place.pictures
}

// placeLookOf reads idet's summary from the end of FFmpeg's log; false where it has none, a place at
// which no picture was decoded. Where the log has more than one, the last is the run's.
func placeLookOf(log string) (placeLook, bool) {
	frames := multiFrame.FindAllStringSubmatch(log, -1)
	if len(frames) == 0 {
		return placeLook{}, false
	}
	counts := numbersOf(frames[len(frames)-1][1:])
	look := placeLook{
		pictures: counts[0] + counts[1] + counts[2] + counts[3], topFirst: counts[0], bottomFirst: counts[1],
	}
	if repeats := repeatedFields.FindAllStringSubmatch(log, -1); len(repeats) > 0 {
		repeated := numbersOf(repeats[len(repeats)-1][1:])
		look.repeated = repeated[1] + repeated[2]
	}
	return look, true
}

// numbersOf is each of the matched counts as a number; the pattern matched digits alone.
func numbersOf(matched []string) []int {
	numbers := make([]int, len(matched))
	for i, text := range matched {
		if number, err := strconv.Atoi(text); err == nil {
			numbers[i] = number // a count too long for an int stays 0
		}
	}
	return numbers
}

// lookArguments are FFmpeg's, for film read as its Input names it: lookPicturesEach pictures of the
// stream streamIndex, decoded from atMs of the film from its start, through idet into the null muxer.
func lookArguments(film execx.Film, streamIndex int, atMs int64) []string {
	arguments := []string{"-nostats", "-ss", strconv.FormatFloat(float64(atMs)/1000, 'f', 3, 64)}
	arguments = append(arguments, film.Input()...)
	return append(arguments,
		"-map", "0:"+strconv.Itoa(streamIndex), "-an", "-sn", "-dn",
		"-frames:v", strconv.Itoa(lookPicturesEach), "-vf", "idet", "-f", "null", "-")
}

// lookPlaces are the places a look decodes pictures at, from the film's start: the middle of each of
// fieldPlaces equal parts of its lengthMs, the probe's (fieldArguments); its start alone where its
// length is not known.
func lookPlaces(lengthMs int64) []int64 {
	if lengthMs <= 0 {
		return []int64{0}
	}
	places := make([]int64, 0, fieldPlaces)
	for place := range int64(fieldPlaces) {
		places = append(places, lengthMs*(2*place+1)/(2*fieldPlaces))
	}
	return places
}

// LookAtFields looks at the pixels of the picture of the stream streamIndex for fields woven into
// pictures coded progressive, or repeated as telecine repeats them (D721): FFmpeg's idet over
// lookPicturesEach pictures at each of the places the probe samples along the film's lengthMs, one
// idle run each, as trickplay's. A place more than half of whose pictures are woven makes the film
// woven, and one a fifth of whose pictures repeat a field makes it telecined, and woven too: a
// telecined film is deinterlaced as any is. Its field order is the one most of the woven pictures have,
// top first where as many are bottom first. A run that fails is an error, and so is a look at which no
// place decoded a picture. What it found is the node's answer, its field order none where the film was
// found neither.
func (prober *Prober) LookAtFields(
	ctx context.Context, film execx.Film, streamIndex int, lengthMs int64,
) (nodeproto.FieldsSampled, error) {
	var found nodeproto.FieldsSampled
	isWoven, topFirst, bottomFirst, looked := false, 0, 0, 0
	for _, atMs := range lookPlaces(lengthMs) {
		ran, err := prober.runner.RunWatched(ctx, execx.WatchedRun{
			Access:        confine.Access{Read: film.Readable()},
			Arguments:     lookArguments(film, streamIndex, atMs),
			LogLimitBytes: maxLookLogBytes,
			Watch: execx.Watch{
				StartGrace: lookStartGrace, StallWindow: lookStallWindow, Deadline: execx.DeadlineFor(lookExpected),
			},
			Film:   film.Stream,
			IsIdle: LookRunsIdle,
		})
		if err != nil {
			return nodeproto.FieldsSampled{}, fmt.Errorf("look at the picture's fields at %d ms: %w", atMs, err)
		}
		place, isRead := placeLookOf(ran.Log)
		if !isRead {
			continue
		}
		looked++
		topFirst += place.topFirst
		bottomFirst += place.bottomFirst
		isWoven = isWoven || place.isWoven()
		found.IsTelecined = found.IsTelecined || place.isTelecined()
	}
	if looked == 0 {
		return nodeproto.FieldsSampled{}, fmt.Errorf("look at the picture's fields: %w", ErrNoPictureSampled)
	}
	if !isWoven && !found.IsTelecined {
		return nodeproto.FieldsSampled{}, nil
	}
	found.FieldOrder = nodeproto.FieldOrderTopFirst
	if bottomFirst > topFirst {
		found.FieldOrder = nodeproto.FieldOrderBottomFirst
	}
	return found, nil
}
