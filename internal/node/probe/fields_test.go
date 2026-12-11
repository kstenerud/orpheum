// SPDX-License-Identifier: AGPL-3.0-or-later

package probe

import (
	"encoding/json"
	"errors"
	"slices"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/node/execx"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// isFieldSampling is whether call is the probe's run that samples a picture's fields along the film.
func isFieldSampling(call testutil.FakeCall) bool {
	return slices.Contains(call.Arguments, "frame=interlaced_frame,top_field_first")
}

// sampledFrame is a picture as ffprobe says of it when sampled: coded as interlaced fields or not, and
// whether its top field comes first.
type sampledFrame struct {
	InterlacedFrame int `json:"interlaced_frame"`
	TopFieldFirst   int `json:"top_field_first"`
}

// ffprobeOutputOfFields is ffprobe's output of a Matroska film of an H.264 picture whose stream says
// fieldOrder ("progressive" or "tt"), lasting 100 s from 2 s in its file's time, the same output
// answering every run, each sampling's pictures frames.
func ffprobeOutputOfFields(t *testing.T, fieldOrder string, frames []sampledFrame) []byte {
	t.Helper()
	output, err := json.Marshal(map[string]any{
		"format": map[string]any{"format_name": "matroska,webm", "duration": "100.000", "start_time": "2.000"},
		"streams": []map[string]any{
			{"index": 0, "codec_type": "audio", "codec_name": "aac", "time_base": "1/1000", "sample_rate": "48000"},
			{
				"index": 1, "codec_type": "video", "codec_name": "h264", "time_base": "1/1000",
				"field_order": fieldOrder,
			},
		},
		"frames": frames,
	})
	if err != nil {
		t.Fatal(err)
	}
	return output
}

// The 12-13 batch's item 3: a picture whose stream says progressive, yet one of its pictures decoded
// along the film is coded as interlaced fields, is interlaced (D645), in that picture's field order; a
// film of both kinds is converted whole.
func TestProbe_APictureSaidProgressiveIsInterlacedWhereASampledPictureIsCodedSo(t *testing.T) {
	t.Parallel()
	for _, test := range []struct {
		name   string
		frames []sampledFrame
		want   string
	}{
		{"every picture progressive", []sampledFrame{{0, 0}, {0, 0}, {0, 0}}, ""},
		{"one interlaced, top first", []sampledFrame{{0, 0}, {1, 1}, {0, 0}}, "tt"},
		{"one interlaced, bottom first", []sampledFrame{{0, 0}, {0, 0}, {1, 0}}, "bb"},
		{"nothing sampled", nil, ""},
	} {
		t.Run(test.name, func(t *testing.T) {
			t.Parallel()
			record, _ := probeOf(t, ffprobeOutputOfFields(t, "progressive", test.frames))
			if got := record.Streams[1].Video.FieldOrder; got != test.want {
				t.Errorf("the picture's field order is %q; want %q", got, test.want)
			}
			if record.Streams[0].Video.FieldOrder != "" {
				t.Errorf("the sound has a field order, %q", record.Streams[0].Video.FieldOrder)
			}
		})
	}
}

// The 12-13 batch's item 3: the picture is decoded at five places, each the middle of a fifth of the
// film in its file's own time, three of its packets at each, and its stream alone; a picture its
// stream already says is interlaced is not sampled, nor read otherwise than its stream says.
func TestProbe_SamplesThePicturesFieldsAtFivePlacesAlongTheFilm(t *testing.T) {
	t.Parallel()
	_, calls := probeOf(t, ffprobeOutputOfFields(t, "progressive", nil))
	at := slices.IndexFunc(calls, isFieldSampling)
	if at < 0 {
		t.Fatalf("no run sampled the picture's fields: %+v", calls)
	}
	arguments := calls[at].Arguments
	if index := slices.Index(arguments, "-select_streams"); index < 0 || arguments[index+1] != "1" {
		t.Errorf("the sampling's arguments %q do not select the picture's stream alone", arguments)
	}
	want := "12.000%+#3,32.000%+#3,52.000%+#3,72.000%+#3,92.000%+#3"
	if index := slices.Index(arguments, "-read_intervals"); index < 0 || arguments[index+1] != want {
		t.Errorf("the sampling's arguments %q do not read %s", arguments, want)
	}
	if arguments[len(arguments)-1] != "file:/media/film.mp4" {
		t.Errorf("the sampling's arguments %q do not name the film by the file: protocol", arguments)
	}

	record, calls := probeOf(t, ffprobeOutputOfFields(t, "tt", []sampledFrame{{1, 0}}))
	if slices.ContainsFunc(calls, isFieldSampling) {
		t.Errorf("a picture its stream says is interlaced was sampled: %+v", calls)
	}
	if got := record.Streams[1].Video.FieldOrder; got != "tt" {
		t.Errorf("the picture's field order is %q; want its stream's, tt", got)
	}
}

// D676 §4: a play's ask samples the picture's stream alone at the one place asked, in the film's own
// time, and answers the field order of what it decoded there; nothing decoded there is said so.
func TestSampleFieldsAt_ReadsTheFieldsOfOnePlace(t *testing.T) {
	t.Parallel()
	for _, test := range []struct {
		name    string
		frames  []sampledFrame
		want    string
		wantErr error
	}{
		{"interlaced, top first", []sampledFrame{{0, 0}, {1, 1}}, "tt", nil},
		{"interlaced, bottom first", []sampledFrame{{1, 0}}, "bb", nil},
		{"progressive", []sampledFrame{{0, 0}, {0, 0}}, "", nil},
		{"nothing decoded", nil, "", ErrNoPictureSampled},
	} {
		t.Run(test.name, func(t *testing.T) {
			t.Parallel()
			output := ffprobeOutputOfFields(t, "progressive", test.frames)
			fake := testutil.InstallFakeFFmpeg(t, testutil.FakeReply{Stdout: string(output)})
			runner, err := execx.NewRunner(fake.Directory)
			if err != nil {
				t.Fatal(err)
			}
			got, err := NewProber(runner, time.Minute).SampleFieldsAt(
				t.Context(), execx.Film{Path: "/media/film.mp4"}, 1, 30_000)
			if !errors.Is(err, test.wantErr) || got != test.want {
				t.Errorf("the place's field order is %q, %v; want %q, %v", got, err, test.want, test.wantErr)
			}
			calls := fake.Calls(t)
			at := slices.IndexFunc(calls, isFieldSampling)
			if at < 0 {
				t.Fatalf("no run sampled the picture's fields: %+v", calls)
			}
			arguments := calls[at].Arguments
			if index := slices.Index(arguments, "-select_streams"); index < 0 || arguments[index+1] != "1" {
				t.Errorf("the sampling's arguments %q do not select the picture's stream alone", arguments)
			}
			if index := slices.Index(arguments, "-read_intervals"); index < 0 || arguments[index+1] != "32.000%+#3" {
				t.Errorf("the sampling's arguments %q do not read 32.000%%+#3 alone", arguments)
			}
		})
	}
}
