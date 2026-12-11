// SPDX-License-Identifier: AGPL-3.0-or-later

package probe

import (
	"encoding/json"
	"slices"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/node/execx"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// tailPacket is a packet as ffprobe lists it: its stream, its time and its length, in its stream's
// time base.
type tailPacket struct {
	StreamIndex int   `json:"stream_index"`
	Pts         int64 `json:"pts"`
	Duration    int64 `json:"duration"`
}

// ffprobeOutputOfEnds is ffprobe's output of an MP4 of a picture and a sound (time base 1/1000) and a
// cover, the container saying it lasts declaredSeconds from startSeconds, whose packets, the same
// output answering the tail's every read, are packets.
func ffprobeOutputOfEnds(t *testing.T, declaredSeconds, startSeconds string, packets []tailPacket) []byte {
	t.Helper()
	output, err := json.Marshal(map[string]any{
		"format": map[string]any{
			"format_name": "mov,mp4,m4a,3gp,3g2,mj2", "duration": declaredSeconds, "start_time": startSeconds,
		},
		"streams": []map[string]any{
			{"index": 0, "codec_type": "video", "codec_name": "h264", "time_base": "1/1000"},
			{"index": 1, "codec_type": "audio", "codec_name": "aac", "time_base": "1/1000", "sample_rate": "44100"},
			{
				"index": 2, "codec_type": "video", "codec_name": "mjpeg", "time_base": "1/90000",
				"disposition": map[string]int{"attached_pic": 1},
			},
		},
		"packets": packets,
	})
	if err != nil {
		t.Fatal(err)
	}
	return output
}

// probeOf is the probe of "/media/film.mp4", each ffprobe run answered with output, and its runs.
func probeOf(t *testing.T, output []byte) (nodeproto.Probe, []testutil.FakeCall) {
	t.Helper()
	fake := testutil.InstallFakeFFmpeg(t, testutil.FakeReply{Stdout: string(output)})
	runner, err := execx.NewRunner(fake.Directory)
	if err != nil {
		t.Fatal(err)
	}
	record, err := NewProber(runner, time.Minute).Probe(t.Context(), execx.Film{Path: "/media/film.mp4"})
	if err != nil {
		t.Fatal(err)
	}
	return record, fake.Calls(t)
}

// D578: the film lasts to the end of its sound or its picture, the later, where its data really ends,
// not where the container's length says, longer or shorter; its cover is no picture of it.
func TestProbe_TheFilmLastsToTheRealEndOfItsLongerTrack(t *testing.T) {
	t.Parallel()
	for _, test := range []struct {
		name                               string
		declared, start                    string
		pictureEnd, soundEnd               int64
		wantLength, wantPicture, wantSound int64
	}{
		{"its picture ends first", "12.000", "0", 7_300, 11_980, 11_980, 7_300, 11_980},
		{"its sound ends first", "12.000", "0", 11_960, 7_300, 11_960, 11_960, 7_300},
		{"its container says more than is there", "12.023", "0", 7_125, 7_105, 7_125, 7_125, 7_105},
		{"its container says less than is there", "10.000", "0", 10_400, 10_350, 10_400, 10_400, 10_350},
		{"it starts late in its file's time", "12.000", "1.500", 13_000, 13_500, 12_000, 11_500, 12_000},
	} {
		t.Run(test.name, func(t *testing.T) {
			t.Parallel()
			packets := []tailPacket{
				{StreamIndex: 0, Pts: test.pictureEnd - 1_000, Duration: 40},
				{StreamIndex: 0, Pts: test.pictureEnd - 40, Duration: 40},
				{StreamIndex: 1, Pts: test.soundEnd - 23, Duration: 23},
				{StreamIndex: 2, Pts: 0, Duration: 100 * 90_000},
			}
			record, _ := probeOf(t, ffprobeOutputOfEnds(t, test.declared, test.start, packets))
			if record.Format.DurationMs != test.wantLength {
				t.Errorf("the film lasts %d ms; want %d", record.Format.DurationMs, test.wantLength)
			}
			if record.Streams[0].DataEndMs != test.wantPicture || record.Streams[1].DataEndMs != test.wantSound {
				t.Errorf("the picture ends at %d ms, the sound at %d; want %d and %d",
					record.Streams[0].DataEndMs, record.Streams[1].DataEndMs, test.wantPicture, test.wantSound)
			}
			if record.Streams[2].DataEndMs != 0 {
				t.Errorf("the cover ends at %d ms; a cover is not measured", record.Streams[2].DataEndMs)
			}
		})
	}
}

// D578: the tail is read from five seconds before the declared end, then four times longer each run
// while a track has no packet in it, to the whole file, read unsought.
func TestProbe_ATailHoldingNoPacketOfATrackIsReadLongerToTheWholeFile(t *testing.T) {
	t.Parallel()
	packets := []tailPacket{{StreamIndex: 1, Pts: 99_977, Duration: 23}}
	record, calls := probeOf(t, ffprobeOutputOfEnds(t, "100.000", "0", packets))
	var intervals []string
	for _, call := range calls[1:] {
		if isFieldSampling(call) {
			continue
		}
		at := slices.Index(call.Arguments, "-read_intervals")
		if at < 0 {
			intervals = append(intervals, "the whole file")
			continue
		}
		intervals = append(intervals, call.Arguments[at+1])
	}
	want := []string{"95.000%", "80.000%", "20.000%", "the whole file"}
	if !slices.Equal(intervals, want) {
		t.Errorf("the tails read %q; want %q", intervals, want)
	}
	if record.Format.DurationMs != 100_000 || record.Streams[0].DataEndMs != 0 {
		t.Errorf("the film lasts %d ms, its picture ends at %d; want its sound's 100000, the picture unmeasured",
			record.Format.DurationMs, record.Streams[0].DataEndMs)
	}
}

// D578: a packet whose time is far past the container's length is a broken time, not data, and does
// not make the film hours long.
func TestProbe_APacketFarPastTheDeclaredLengthIsNoEnd(t *testing.T) {
	t.Parallel()
	packets := []tailPacket{
		{StreamIndex: 0, Pts: 11_960, Duration: 40},
		{StreamIndex: 1, Pts: 11_977, Duration: 23},
		{StreamIndex: 1, Pts: 4 * 3_600_000, Duration: 23},
	}
	record, _ := probeOf(t, ffprobeOutputOfEnds(t, "12.000", "0", packets))
	if record.Format.DurationMs != 12_000 {
		t.Errorf("the film lasts %d ms; want 12000", record.Format.DurationMs)
	}
}

// D578 with D534 §1: a sound whose first packet is stretched plays that much earlier than its data
// says, so its end in the film is its data's end less the stretch (file 18306's sound, read 31.9 s
// late, ends before its picture).
func TestWithFilmLength_AStretchedSoundEndsWhereItPlays(t *testing.T) {
	t.Parallel()
	record := nodeproto.Probe{
		Format: nodeproto.ProbeFormat{DurationMs: 1_047_570},
		Streams: []nodeproto.ProbeStream{
			{Kind: "video"},
			{Kind: "audio", Audio: nodeproto.ProbeAudio{FirstPacketStretchMs: 31_900}},
		},
	}
	got := withFilmLength(record, []int{0, 1}, map[int]int64{0: 1_027_190, 1: 1_047_570})
	if got.Format.DurationMs != 1_027_190 {
		t.Errorf("the film lasts %d ms; want its picture's 1027190, the sound playing to 1015670",
			got.Format.DurationMs)
	}
	if got.Streams[1].DataEndMs != 1_047_570 {
		t.Errorf("the sound's data ends at %d ms; want 1047570, its data's own", got.Streams[1].DataEndMs)
	}
}
