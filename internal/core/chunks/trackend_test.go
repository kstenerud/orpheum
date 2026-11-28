// SPDX-License-Identifier: AGPL-3.0-or-later

package chunks

import (
	"errors"
	"fmt"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/library/librarytest"
)

// trackEnds is the probe of a film of durationMs whose picture's data ends at pictureEndMs and whose
// first sound's, its own six channels, ends at soundEndMs, as its probe measured them (D578).
func trackEnds(durationMs, pictureEndMs, soundEndMs int64) string {
	return fmt.Sprintf(`{"format":{"durationMs":%d,"bitRateBps":4000000},"streams":[`+
		`{"kind":"video","codec":"h264","dataEndMs":%d,"video":{"width":1920,"height":1080}},`+
		`{"streamIndex":1,"kind":"audio","codec":"ac3","language":"en","dataEndMs":%d,`+
		`"audio":{"channelCount":6}},`+
		`{"streamIndex":2,"kind":"audio","codec":"aac","dataEndMs":%d,"audio":{"channelCount":2}}]}`,
		durationMs, pictureEndMs, soundEndMs, durationMs)
}

// A track whose sound ends before its film does is never offered copied, though its player plays it
// as it is: a copy cannot be filled with silence, and its last chunk was short of the film's end; the
// top plays the sound made of it, silent to the end (D578, D577). One ending within a few frames of
// the film is copied.
func TestStoreFileOf_ATrackWhoseSoundEndsBeforeItsFilmIsNeverCopied(t *testing.T) {
	t.Parallel()
	const filmMs = filmMinutes * 60_000
	for _, test := range []struct {
		name       string
		soundEndMs int64
		isCopied   bool
	}{
		{"its sound ends 20 s early", filmMs - 20_000, false},
		{"its sound ends with the film", filmMs - 100, true},
	} {
		t.Run(test.name, func(t *testing.T) {
			t.Parallel()
			service, _ := chunksFixture(t, newFakeQueue(), fakeNode{})
			librarytest.Probe(t, service.database, librarytest.ProbeSpec{
				FileID: 1, DurationMs: filmMs, ProbeJSON: trackEnds(filmMs, filmMs, test.soundEndMs),
			})
			_, err := service.StoreFileOf(t.Context(), playsOwnSound(), "sound0-own", "00009.m4s")
			if isRefused := errors.Is(err, ErrNoStream); isRefused == test.isCopied {
				t.Errorf("track 0 copied = %v; want it copied: %v", err, test.isCopied)
			}
		})
	}
}

// A film cut on time whose picture ends before its sound does starts no chunk past its picture's
// end: its last chunk runs from there to the film's end, its last picture held, as a quality's run
// past the picture's end had no picture to cut at and was refused (D578).
func TestMediaPlaylist_AFilmCutOnTimeStartsNoChunkPastItsPicturesEnd(t *testing.T) {
	t.Parallel()
	const filmMs = filmMinutes * 60_000
	service, _ := chunksFixture(t, newFakeQueue(), fakeNode{})
	librarytest.Probe(t, service.database, librarytest.ProbeSpec{
		FileID: 1, DurationMs: filmMs, ProbeJSON: trackEnds(filmMs, filmMs-60_000, filmMs),
	})
	onTime := Playback{FileID: 1, IsSourcePictureDecodable: true, IsOnTime: true}
	stream, err := service.MediaPlaylist(t.Context(), onTime, "q1200k480p")
	if err != nil {
		t.Fatal(err)
	}
	durations := strings.Split(stream, "#EXTINF:")[1:]
	if len(durations) != (filmMs-60_000)/2000 || !strings.HasPrefix(durations[len(durations)-1], "62.000,") {
		t.Errorf("its quality's playlist =\n%s\nwant a chunk every 2 s to the picture's end, the last 62 s long",
			stream)
	}
}
